import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import * as monipay from "@/lib/monipay";
import { applyCommission, getPlatformSettings } from "@/lib/platform-settings";
import { MIN_PAYOUT_KOBO } from "@/lib/payouts";
import {
  claimItems,
  findCandidatePurchases,
  loadSheetContext,
  markSettledPurchases,
  planArtistShares,
  releaseItems,
  syncUnpaidItems,
} from "@/lib/payout-shares";
import { rateLimitCheck, tooManyRequests } from "@/lib/rate-limit";

// Artist-initiated withdrawal: the single-pot payout path. Paystack diaspora
// revenue settles into the Monipay account off-band, so everything the
// artist is owed pays out through one Monipay transfer when they tap
// Withdraw -- no per-gateway splits, no admin button. Split sheets divide
// each purchase first; this pays out only the artist's own shares.
//
// Safety mirrors the admin trigger's claim-then-pay: sync ledger items,
// flip paid_out on exactly the still-unpaid items FIRST, move the claimed
// sum, and release the claims if anything downstream throws. The ₦10k floor
// is enforced on the claimed sum (not the estimate), so two racing taps
// can't each pay a sub-minimum sliver -- the loser claims zero and is
// refused.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  // Real money movement: a few attempts a day per artist is plenty, and it
  // blunts double-tap/retry hammering on top of the claim guard below.
  const limit = rateLimitCheck(`withdraw:${user.id}`, {
    windowMs: 24 * 60 * 60 * 1000,
    max: 3,
  });
  if (!limit.allowed) {
    return tooManyRequests(limit.retryAfterMs);
  }

  const admin = createAdminClient();

  const { data: artist } = await admin
    .from("artists")
    .select("id, approval_status")
    .eq("id", user.id)
    .single();

  // Bank details live in a RLS-protected table with no anon policy.
  const { data: payout } = await admin
    .from("artist_payout_details")
    .select("bank_code, account_number, account_name, monipay_recipient_code")
    .eq("artist_id", user.id)
    .maybeSingle();

  if (!artist || artist.approval_status !== "approved") {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }
  if (!payout?.bank_code || !payout.account_number || !payout.account_name) {
    return NextResponse.json(
      {
        error: "Add your payout bank details first.",
        code: "NO_BANK_DETAILS",
      },
      { status: 400 },
    );
  }

  const settings = await getPlatformSettings(admin);

  const { data: ownDrops } = await admin
    .from("drops")
    .select("id")
    .eq("artist_id", user.id);
  const ownDropIds = (ownDrops ?? []).map((d) => d.id);

  // Tickets belong to whoever created the show, and carry no split sheet.
  const { data: ownShows } = await admin
    .from("shows")
    .select("id")
    .eq("artist_id", user.id);
  const ownShowIds = (ownShows ?? []).map((s) => s.id);

  // Own unsettled rows plus others' rows where this artist holds a split.
  const candidates = await findCandidatePurchases(admin, user.id, ownDropIds);
  const ctx = await loadSheetContext(
    admin,
    candidates.map((p) => p.track_id).filter((t): t is string => t !== null),
    candidates.map((p) => p.drop_id),
  );
  const { shares, payeesByPurchase } = planArtistShares(
    user.id,
    candidates,
    settings.dropCommissionBps,
    ctx,
  );

  const [{ data: unpaidGifts }, { data: unpaidMerch }, { data: unpaidTickets }, { data: unpaidRoyalties }] =
    await Promise.all([
      admin
        .from("gifts")
        .select("id, amount_kobo")
        .eq("artist_id", user.id)
        .eq("status", "success")
        .eq("paid_out", false),
      admin
        .from("merch_orders")
        .select("id, amount_kobo, merch_items!inner(artist_id)")
        .eq("status", "success")
        .eq("paid_out", false)
        .eq("merch_items.artist_id", user.id),
      ownShowIds.length > 0
        ? admin
            .from("show_tickets")
            .select("id, amount_kobo")
            .in("show_id", ownShowIds)
            .eq("status", "success")
            .eq("paid_out", false)
        : Promise.resolve({ data: [] as { id: string; amount_kobo: number }[] }),
      // Streaming royalties are already net of the distributor's cut and are
      // 100% the rights holders' -- no Preem commission applies.
      admin
        .from("royalty_earnings")
        .select("id, amount_kobo")
        .eq("artist_id", user.id)
        .eq("paid_out", false),
    ]);

  const { data: unpaidWalletRows } = await admin
    .from("artist_wallet_entries")
    .select("id, amount_kobo")
    .eq("artist_id", user.id)
    .eq("paid_out", false);
  const walletIds = (unpaidWalletRows ?? []).map((w) => w.id as string);

  const purchaseIds = [...shares.keys()];
  const giftIds = (unpaidGifts ?? []).map((g) => g.id);
  const merchIds = (unpaidMerch ?? []).map((m) => m.id);
  const ticketIds = ((unpaidTickets ?? []) as { id: string }[]).map((t) => t.id);
  const royaltyIds = ((unpaidRoyalties ?? []) as { id: string }[]).map((r) => r.id);
  if (
    purchaseIds.length === 0 &&
    giftIds.length === 0 &&
    merchIds.length === 0 &&
    ticketIds.length === 0 &&
    royaltyIds.length === 0 &&
    walletIds.length === 0
  ) {
    return NextResponse.json(
      {
        error: "Nothing to withdraw yet.",
        code: "NOTHING_OWED",
        availableKobo: 0,
        minimumKobo: MIN_PAYOUT_KOBO,
      },
      { status: 400 },
    );
  }

  // A pending payout means a transfer may already be with the gateway. Never
  // claim fresh rows or send a second transfer until that one is resolved.
  const { data: pendingPayout } = await admin
    .from("payouts")
    .select("id, paystack_transfer_ref, amount_kobo")
    .eq("artist_id", user.id)
    .eq("status", "pending")
    .limit(1)
    .maybeSingle();
  if (pendingPayout) {
    return NextResponse.json(
      {
        error:
          "A withdrawal is already being processed. Check your payout history before trying again.",
        code: "PAYOUT_IN_PROGRESS",
        reference: pendingPayout.paystack_transfer_ref,
      },
      { status: 409 },
    );
  }

  const claimedItemIds: string[] = [];
  const claimedGiftIds: string[] = [];
  const claimedMerchIds: string[] = [];
  const claimedTicketIds: string[] = [];
  const claimedRoyaltyIds: string[] = [];
  const claimedWalletIds: string[] = [];
  let claimedKobo = 0;
  let transferAttempted = false;

  async function releaseClaims() {
    if (claimedItemIds.length > 0) await releaseItems(admin, claimedItemIds);
    if (claimedGiftIds.length > 0) {
      await admin.from("gifts").update({ paid_out: false }).in("id", claimedGiftIds);
    }
    if (claimedMerchIds.length > 0) {
      await admin.from("merch_orders").update({ paid_out: false }).in("id", claimedMerchIds);
    }
    if (claimedTicketIds.length > 0) {
      await admin.from("show_tickets").update({ paid_out: false }).in("id", claimedTicketIds);
    }
    if (claimedRoyaltyIds.length > 0) {
      await admin
        .from("royalty_earnings")
        .update({ paid_out: false, paid_at: null })
        .in("id", claimedRoyaltyIds);
    }
    if (claimedWalletIds.length > 0) {
      await admin
        .from("artist_wallet_entries")
        .update({ paid_out: false, paid_at: null })
        .in("id", claimedWalletIds);
    }
  }

  try {
    if (purchaseIds.length > 0) {
      const itemIds = await syncUnpaidItems(
        admin,
        user.id,
        new Map(purchaseIds.map((id) => [id, shares.get(id) ?? 0])),
      );
      const claimed = await claimItems(admin, user.id, itemIds);
      for (const row of claimed) {
        claimedItemIds.push(row.id);
        claimedKobo += row.amount_kobo;
      }
    }
    if (giftIds.length > 0) {
      const { data: claimed, error } = await admin
        .from("gifts")
        .update({ paid_out: true })
        .in("id", giftIds)
        .eq("status", "success")
        .eq("paid_out", false)
        .select("id, amount_kobo");
      if (error) throw new Error(error.message);
      for (const row of claimed ?? []) {
        claimedGiftIds.push(row.id);
        claimedKobo += applyCommission(row.amount_kobo, settings.giftCommissionBps);
      }
    }
    if (merchIds.length > 0) {
      const { data: claimed, error } = await admin
        .from("merch_orders")
        .update({ paid_out: true })
        .in("id", merchIds)
        .eq("status", "success")
        .eq("paid_out", false)
        .select("id, amount_kobo");
      if (error) throw new Error(error.message);
      for (const row of claimed ?? []) {
        claimedMerchIds.push(row.id);
        claimedKobo += applyCommission(row.amount_kobo, settings.merchCommissionBps);
      }
    }
    if (ticketIds.length > 0) {
      const { data: claimed, error } = await admin
        .from("show_tickets")
        .update({ paid_out: true })
        .in("id", ticketIds)
        .eq("status", "success")
        .eq("paid_out", false)
        .select("id, amount_kobo");
      if (error) throw new Error(error.message);
      for (const row of claimed ?? []) {
        claimedTicketIds.push(row.id);
        claimedKobo += applyCommission(row.amount_kobo, settings.showCommissionBps);
      }
    }
    if (walletIds.length > 0) {
      // Campaign refunds are the artist's own money, so no commission applies.
      const { data: claimed, error } = await admin
        .from("artist_wallet_entries")
        .update({ paid_out: true, paid_at: new Date().toISOString() })
        .in("id", walletIds)
        .eq("artist_id", user.id)
        .eq("paid_out", false)
        .select("id, amount_kobo");
      if (error) throw new Error(error.message);
      for (const row of claimed ?? []) {
        claimedWalletIds.push(row.id);
        claimedKobo += row.amount_kobo;
      }
    }
    if (royaltyIds.length > 0) {
      const { data: claimed, error } = await admin
        .from("royalty_earnings")
        .update({ paid_out: true, paid_at: new Date().toISOString() })
        .in("id", royaltyIds)
        .eq("artist_id", user.id)
        .eq("paid_out", false)
        .select("id, amount_kobo");
      if (error) throw new Error(error.message);
      for (const row of claimed ?? []) {
        claimedRoyaltyIds.push(row.id);
        claimedKobo += row.amount_kobo;
      }
    }

    if (claimedKobo < MIN_PAYOUT_KOBO) {
      // Below the floor: release the claims so the rows keep accumulating
      // toward the next attempt instead of stranding paid_out.
      await releaseClaims();
      return NextResponse.json(
        {
          error: "Withdrawals start at ₦10,000 — keep selling.",
          code: "BELOW_MINIMUM",
          availableKobo: claimedKobo,
          minimumKobo: MIN_PAYOUT_KOBO,
        },
        { status: 400 },
      );
    }

    let recipientCode = payout.monipay_recipient_code as string | null;
    if (!recipientCode) {
      const recipient = await monipay.createTransferRecipient({
        name: payout.account_name,
        accountNumber: payout.account_number,
        bankCode: payout.bank_code,
      });
      recipientCode = recipient.recipient_code;
      await admin
        .from("artist_payout_details")
        .update({ monipay_recipient_code: recipientCode, updated_at: new Date().toISOString() })
        .eq("artist_id", user.id);
    }

    const reference = `withdraw_${crypto.randomUUID()}`;
    // Record intent FIRST, with a stable reference. If the gateway call
    // times out after accepting the transfer, a retry reuses this row's
    // reference and the claims stay locked -- no second credit.
    const { error: payoutError } = await admin.from("payouts").insert({
      artist_id: user.id,
      amount_kobo: claimedKobo,
      paystack_transfer_ref: reference,
      status: "pending",
      payout_week: new Date().toISOString().slice(0, 10),
      gateway: "monipay",
    });
    if (payoutError) throw new Error("Could not record the payout.");

    transferAttempted = true;
    let transferStatus: string;
    try {
      const transfer = await monipay.initiateTransfer({
        amountKobo: claimedKobo,
        recipientCode,
        reason: "Preem artist withdrawal",
        reference,
      });
      transferStatus = transfer.status;
    } catch {
      // Monipay has no status-verification endpoint. The transfer may already
      // be in flight, so keep the payout pending and the claims locked.
      return NextResponse.json(
        {
          error: `Transfer status is unknown — your withdrawal is being checked. Quote ${reference} to support.`,
          code: "TRANSFER_UNCERTAIN",
          reference,
        },
        { status: 502 },
      );
    }

    // Monipay has no status-verification endpoint. Anything short of an
    // explicit success is uncertain -- keep the payout pending and the claims
    // locked rather than risking a second credit on a later retry.
    if (transferStatus !== "success") {
      return NextResponse.json(
        {
          error: `Transfer status is ${transferStatus} — your withdrawal is being checked. Quote ${reference} to support.`,
          code: "TRANSFER_UNCERTAIN",
          reference,
        },
        { status: 502 },
      );
    }

    await admin
      .from("payouts")
      .update({ status: "success" })
      .eq("paystack_transfer_ref", reference);

    // Only after a recorded, successful transfer: settle fully-paid rows.
    await markSettledPurchases(admin, purchaseIds, payeesByPurchase);

    return NextResponse.json({ ok: true, amountKobo: claimedKobo });
  } catch (err) {
    // Only release claims when we are certain no money moved. Once the
    // gateway call was attempted, an error may be a timeout after a successful
    // credit -- those rows stay locked and the payout row stays pending.
    if (!transferAttempted) await releaseClaims();
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json({ error: "Transfer failed" }, { status: 502 });
  }
}
