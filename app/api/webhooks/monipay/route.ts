import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  verifyTransaction as verifyMonipayTransaction,
  monipayCandidateRefs,
  monipayCollected,
} from "@/lib/monipay";
import { markPurchaseSuccess } from "@/lib/purchases";
import { markShowTicketSuccess } from "@/lib/show-tickets";
import { markGiftSuccess } from "@/lib/gifts";
import { markMerchOrderSuccess } from "@/lib/merch";
import { markDistributionUnlockSuccess } from "@/lib/distribution/unlock";
import { markCuratorCampaignPaid } from "@/lib/curator-campaigns";
import { claimGatewayPayment } from "@/lib/payment-dedup";

// POST https://preem.ng/api/webhooks/monipay
// (paste this URL into the Monipay dashboard webhook setting).
//
// Server-side safety net for Monipay payments: the popup confirms under
// Monipay's own reference, so if the buyer closes the tab before the
// frontend callback runs, this is what still grants access.
//
// Trust model: Monipay's webhook signing is undocumented, so this endpoint
// does NOT rely on it. Instead the event is treated as a *trigger* only --
// every candidate reference in the payload is re-verified live against
// Monipay's API (secret key) and a row is marked only on a success response
// whose amount covers the recorded price. Forged events verify-fail and
// mark nothing. Both mark helpers are idempotent, so retries and
// double-delivery (popup callback + webhook) are safe.
export async function POST(req: Request) {
  const rawBody = await req.text();
  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const supabase = createAdminClient();
  // Never trust a reference supplied only in the webhook body: a caller with
  // one real payment could otherwise replay it against any pending row it
  // names in metadata. Monipay's verify response tells us the reference the
  // transaction was actually registered under -- use that, and nothing else.
  const eventName =
    event && typeof event === "object" && "event" in event
      ? String((event as Record<string, unknown>).event)
      : "unknown";
  const candidates = monipayCandidateRefs(event);

  let matched: string | null = null;
  for (const candidate of candidates) {
    try {
      const tx = await verifyMonipayTransaction(candidate);
      if (tx.status !== "success") continue;
      // Monipay's `amount` is net of its fee; every guard compares gross.
      const paidAmount = monipayCollected(tx);
      const registeredRef =
        typeof tx.reference === "string" && tx.reference.length >= 4
          ? tx.reference
          : candidate;
      const targets = [registeredRef];

      // One payment may only ever mark one Preem row, no matter how many
      // times this webhook is replayed with different metadata.
      const claimed = await claimGatewayPayment(
        supabase,
        "monipay",
        registeredRef,
        paidAmount,
      );
      if (!claimed) continue;

      for (const target of targets) {
        const [purchase, ticket, gift, merch, unlock, campaign] = await Promise.all([
          markPurchaseSuccess(supabase, target, paidAmount),
          markShowTicketSuccess(supabase, target, paidAmount),
          markGiftSuccess(supabase, target, paidAmount),
          markMerchOrderSuccess(supabase, target, paidAmount),
          markDistributionUnlockSuccess(supabase, target, paidAmount),
          markCuratorCampaignPaid(supabase, target, paidAmount),
        ]);
        if (
          (purchase && purchase.status === "success") ||
          (ticket && ticket.status === "success") ||
          (gift && gift.status === "success") ||
          (merch && merch.status === "success") ||
          (unlock && unlock.status === "paid") ||
          (campaign && campaign.payment_status === "paid")
        ) {
          matched = target;
          break;
        }
      }
      if (matched) break;
    } catch (e) {
      console.error(
        `monipay webhook verify threw (candidate ${candidate.slice(0, 24)}):`,
        e instanceof Error ? e.message : e,
      );
    }
  }

  console.log(
    `monipay webhook: event=${eventName} candidates=${candidates.length} matched=${matched ?? "none"}`,
  );
  return NextResponse.json({ received: true });
}
