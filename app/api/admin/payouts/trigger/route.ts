import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import * as paystack from "@/lib/paystack";
import * as monipay from "@/lib/monipay";
import { applyCommission, getPlatformSettings } from "@/lib/platform-settings";
// settings.showCommissionBps replaced by settings.showCommissionBps
import {
  claimItems,
  findCandidatePurchases,
  loadSheetContext,
  markSettledPurchases,
  planArtistShares,
  releaseItems,
  syncUnpaidItems,
} from "@/lib/payout-shares";
import { parseBody } from "@/lib/http";

const schema = z.object({ artistId: z.string().uuid() });

type Gateway = "paystack" | "monipay";

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { artistId } = parsed.data;

  const supabase = createAdminClient();

  const { data: artist } = await supabase
    .from("artists")
    .select("*")
    .eq("id", artistId)
    .single();

  // Bank details are in a RLS-protected table with no anon policy.
  const { data: payout } = await supabase
    .from("artist_payout_details")
    .select("*")
    .eq("artist_id", artistId)
    .maybeSingle();

  if (!artist) {
    return NextResponse.json({ error: "Artist not found" }, { status: 404 });
  }
  if (!payout?.bank_code || !payout.account_number || !payout.account_name) {
    return NextResponse.json(
      { error: "Artist hasn't added payout bank details yet." },
      { status: 400 },
    );
  }

  const settings = await getPlatformSettings(supabase);

  const { data: drops } = await supabase
    .from("drops")
    .select("id")
    .eq("artist_id", artistId);
  const dropIds = (drops ?? []).map((d) => d.id);

  // Multi-payee candidates: own unsettled rows plus others' rows where this
  // artist holds a split. Gifts stay owner-only (no split sheets on gifts).
  const candidates = await findCandidatePurchases(supabase, artistId, dropIds);
  const ctx = await loadSheetContext(
    supabase,
    candidates.map((p) => p.track_id).filter((t): t is string => t !== null),
    candidates.map((p) => p.drop_id),
  );
  const { shares, payeesByPurchase } = planArtistShares(
    artistId,
    candidates,
    settings.dropCommissionBps,
    ctx,
  );
  const gatewayByPurchase = new Map(candidates.map((p) => [p.id, p.gateway ?? "paystack"]));

  const { data: unpaidGifts } = await supabase
    .from("gifts")
    .select("id, amount_kobo")
    .eq("artist_id", artistId)
    .eq("status", "success")
    .eq("paid_out", false);

  // Gifts only ever go through Paystack today (checkout gateway choice
  // applies to drop purchases only) -- folded into the Paystack bucket.
  const gifts = unpaidGifts ?? [];

  const { data: unpaidMerch } = await supabase
    .from("merch_orders")
    .select("id, amount_kobo, gateway, merch_items!inner(artist_id)")
    .eq("status", "success")
    .eq("paid_out", false)
    .eq("merch_items.artist_id", artistId);

  // Merch rides the rail each order paid on; Squad merch (no transfer rail
  // yet, settles off-band) folds into the Paystack bucket like gifts do.
  const merch = unpaidMerch ?? [];
  const paystackMerch = merch.filter((m) => (m.gateway ?? "paystack") !== "monipay");
  const monipayMerch = merch.filter((m) => m.gateway === "monipay");

  // Tickets belong to whoever created the show and carry no split sheet.
  const { data: artistShows } = await supabase
    .from("shows")
    .select("id")
    .eq("artist_id", artistId);
  const showIds = (artistShows ?? []).map((s) => s.id);
  const { data: unpaidTickets } =
    showIds.length > 0
      ? await supabase
          .from("show_tickets")
          .select("id, amount_kobo, gateway")
          .in("show_id", showIds)
          .eq("status", "success")
          .eq("paid_out", false)
      : { data: [] as { id: string; amount_kobo: number; gateway: string | null }[] };
  const tickets = (unpaidTickets ?? []) as {
    id: string;
    amount_kobo: number;
    gateway: string | null;
  }[];
  const paystackTickets = tickets.filter((t) => (t.gateway ?? "paystack") !== "monipay");
  const monipayTickets = tickets.filter((t) => t.gateway === "monipay");

  const paystackPurchases = [...shares.keys()].filter(
    (id) => gatewayByPurchase.get(id) !== "monipay",
  );
  const monipayPurchases = [...shares.keys()].filter(
    (id) => gatewayByPurchase.get(id) === "monipay",
  );

  // Pre-check so the common "nothing to do" case exits before claiming.
  // Amounts are this artist's sheet shares, not full purchase values.
  const shareOf = (id: string) => shares.get(id) ?? 0;
  const merchOf = (rows: typeof merch) =>
    rows.reduce((sum, m) => sum + applyCommission(m.amount_kobo, settings.merchCommissionBps), 0);
  const ticketOf = (rows: typeof tickets) =>
    rows.reduce((sum, t) => sum + applyCommission(t.amount_kobo, settings.showCommissionBps), 0);
  const paystackAmountKobo =
    paystackPurchases.reduce((sum, id) => sum + shareOf(id), 0) +
    gifts.reduce((sum, g) => sum + applyCommission(g.amount_kobo, settings.giftCommissionBps), 0) +
    merchOf(paystackMerch) +
    ticketOf(paystackTickets);
  const monipayAmountKobo =
    monipayPurchases.reduce((sum, id) => sum + shareOf(id), 0) +
    merchOf(monipayMerch) +
    ticketOf(monipayTickets);

  if (paystackAmountKobo <= 0 && monipayAmountKobo <= 0) {
    return NextResponse.json({ error: "Nothing to pay out." }, { status: 400 });
  }

  const results: { gateway: Gateway; amountKobo: number }[] = [];

  // Claim-then-pay on ledger items: sync fresh amounts, flip paid_out on
  // exactly the still-unpaid items FIRST (the conditional update returns
  // what THIS call claimed), then transfer the claimed sum. Two concurrent
  // triggers can no longer both pay the same items -- the loser claims zero
  // and moves on. If anything throws after claiming (recipient creation,
  // transfer), the claim is reverted so a retry picks the money back up.
  async function payOutVia(
    gateway: Gateway,
    candidatePurchases: string[],
    candidateGifts: { id: string }[],
    candidateMerch: { id: string }[] = [],
    candidateTickets: { id: string }[] = [],
  ) {
    const client = gateway === "monipay" ? monipay : paystack;

    // A pending payout may already be with the gateway. Never claim fresh
    // rows or send a second transfer until that one is resolved.
    const { data: pendingPayout } = await supabase
      .from("payouts")
      .select("id, paystack_transfer_ref")
      .eq("artist_id", artistId)
      .eq("gateway", gateway)
      .eq("status", "pending")
      .limit(1)
      .maybeSingle();
    if (pendingPayout) {
      throw new Error(
        `A ${gateway} payout is already pending (${pendingPayout.paystack_transfer_ref}). Resolve it before retrying.`,
      );
    }

    const claimedItemIds: string[] = [];
    let claimedKobo = 0;
    const claimedGiftIds: string[] = [];
    let claimedGiftKobo = 0;
    const claimedMerchIds: string[] = [];
    let claimedMerchKobo = 0;
    const claimedTicketIds: string[] = [];
    let claimedTicketKobo = 0;
    let transferAttempted = false;

    async function releaseClaims() {
      if (claimedItemIds.length > 0) await releaseItems(supabase, claimedItemIds);
      if (claimedGiftIds.length > 0) {
        await supabase.from("gifts").update({ paid_out: false }).in("id", claimedGiftIds);
      }
      if (claimedMerchIds.length > 0) {
        await supabase.from("merch_orders").update({ paid_out: false }).in("id", claimedMerchIds);
      }
      if (claimedTicketIds.length > 0) {
        await supabase.from("show_tickets").update({ paid_out: false }).in("id", claimedTicketIds);
      }
    }

    try {
      if (candidatePurchases.length > 0) {
        // Sync fresh sheet amounts, then claim exactly this call's items.
        const itemIds = await syncUnpaidItems(
          supabase,
          artistId,
          new Map(candidatePurchases.map((id) => [id, shares.get(id) ?? 0])),
        );
        const claimed = await claimItems(supabase, artistId, itemIds);
        for (const row of claimed) {
          claimedItemIds.push(row.id);
          claimedKobo += row.amount_kobo;
        }
      }
      if (candidateGifts.length > 0) {
        const { data: claimed, error } = await supabase
          .from("gifts")
          .update({ paid_out: true })
          .in("id", candidateGifts.map((g) => g.id))
          .eq("status", "success")
          .eq("paid_out", false)
          .select("id, amount_kobo");
        if (error) throw new Error(error.message);
        for (const row of claimed ?? []) {
          claimedGiftIds.push(row.id);
          claimedGiftKobo += applyCommission(row.amount_kobo, settings.giftCommissionBps);
        }
      }
      if (candidateMerch.length > 0) {
        const { data: claimed, error } = await supabase
          .from("merch_orders")
          .update({ paid_out: true })
          .in("id", candidateMerch.map((m) => m.id))
          .eq("status", "success")
          .eq("paid_out", false)
          .select("id, amount_kobo");
        if (error) throw new Error(error.message);
        for (const row of claimed ?? []) {
          claimedMerchIds.push(row.id);
          claimedMerchKobo += applyCommission(row.amount_kobo, settings.merchCommissionBps);
        }
      }
      if (candidateTickets.length > 0) {
        const { data: claimed, error } = await supabase
          .from("show_tickets")
          .update({ paid_out: true })
          .in("id", candidateTickets.map((t) => t.id))
          .eq("status", "success")
          .eq("paid_out", false)
          .select("id, amount_kobo");
        if (error) throw new Error(error.message);
        for (const row of claimed ?? []) {
          claimedTicketIds.push(row.id);
          claimedTicketKobo += applyCommission(row.amount_kobo, settings.showCommissionBps);
        }
      }

      const totalKobo =
        gateway === "paystack"
          ? claimedKobo + claimedGiftKobo + claimedMerchKobo + claimedTicketKobo
          : claimedKobo + claimedMerchKobo + claimedTicketKobo;
      if (totalKobo <= 0) return;

      const recipientColumn =
        gateway === "monipay" ? "monipay_recipient_code" : "paystack_recipient_code";
      let recipientCode = payout[recipientColumn] as string | null;

      if (!recipientCode) {
        const recipient = await client.createTransferRecipient({
          name: payout.account_name,
          accountNumber: payout.account_number,
          bankCode: payout.bank_code,
        });
        recipientCode = recipient.recipient_code;
        await supabase
          .from("artist_payout_details")
          .update({ [recipientColumn]: recipientCode, updated_at: new Date().toISOString() })
          .eq("artist_id", artistId);
      }

      const reference = `payout_${crypto.randomUUID()}`;
      // Record intent with a stable reference before moving money. A timeout
      // after acceptance must not cause a second transfer with a new ref.
      const { error: payoutError } = await supabase.from("payouts").insert({
        artist_id: artistId,
        amount_kobo: totalKobo,
        paystack_transfer_ref: reference,
        status: "pending",
        payout_week: new Date().toISOString().slice(0, 10),
        gateway,
      });
      if (payoutError) throw new Error("Could not record the payout.");

      transferAttempted = true;
      let transferStatus: string;
      try {
        const transfer = await client.initiateTransfer({
          amountKobo: totalKobo,
          recipientCode,
          reason: "Preem weekly payout",
          reference,
        });
        transferStatus = transfer.status;
      } catch {
        // Ambiguous: the gateway may have accepted it. Keep claims locked.
        throw new Error(
          `Transfer status is unknown for ${gateway} payout ${reference}. Resolve it before retrying.`,
        );
      }

      let finalStatus = transferStatus === "success" ? "success" : "failed";
      if (finalStatus !== "success" && gateway === "paystack") {
        // Paystack can be polled; only a confirmed success may settle. A
        // still-pending or unverifiable transfer keeps its claims locked.
        try {
          const verified = await paystack.verifyTransfer(reference);
          if (verified.status === "success") finalStatus = "success";
          else
            throw new Error(
              `Paystack payout ${reference} is ${verified.status}. Claims stay locked to prevent a double payment.`,
            );
        } catch (e) {
          if (e instanceof Error && e.message.includes(reference)) throw e;
          throw new Error(
            `Could not verify Paystack payout ${reference}. Claims stay locked to prevent a double payment.`,
          );
        }
      }
      if (finalStatus !== "success" && gateway === "monipay") {
        // No verification endpoint exists, so a non-success response may
        // still mean the transfer reached the bank. Keep it pending.
        throw new Error(
          `Monipay payout ${reference} returned ${transferStatus}. Claims stay locked to prevent a double payment.`,
        );
      }
      await supabase
        .from("payouts")
        .update({ status: finalStatus })
        .eq("paystack_transfer_ref", reference);

      if (finalStatus !== "success") {
        // Gateway explicitly reported failure: safe to let rows be reclaimed.
        await releaseClaims();
        throw new Error(`${gateway} transfer failed — no money was sent.`);
      }

      results.push({ gateway, amountKobo: totalKobo });

      // Only after a recorded, successful transfer: fully-settled purchases
      // stop rescanning. Everything else stays open for future runs.
      await markSettledPurchases(supabase, candidatePurchases, payeesByPurchase);
    } catch (err) {
      // Release only when we are certain no money moved. Once a transfer was
      // attempted, an error may be a timeout after a successful credit; the
      // claims stay locked and the payout row stays pending.
      if (!transferAttempted) await releaseClaims();
      throw err;
    }
  }

  try {
    await payOutVia("paystack", paystackPurchases, gifts, paystackMerch, paystackTickets);
    await payOutVia("monipay", monipayPurchases, [], monipayMerch, monipayTickets);

    return NextResponse.json({
      ok: true,
      amountKobo: results.reduce((sum, r) => sum + r.amountKobo, 0),
      results,
    });
  } catch (err) {
    // Whichever transfers already succeeded are recorded and stay claimed;
    // the failing leg's rows were released, so a retry naturally skips
    // what's already been paid.
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Transfer failed" },
      { status: 502 },
    );
  }
}
