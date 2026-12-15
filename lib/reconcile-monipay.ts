import type { SupabaseClient } from "@supabase/supabase-js";
import { monipayCollected, verifyTransaction } from "./monipay";
import { markPurchaseSuccess } from "./purchases";
import { markShowTicketSuccess } from "./show-tickets";
import { markGiftSuccess } from "./gifts";
import { markMerchOrderSuccess } from "./merch";
import { markDistributionUnlockSuccess } from "./distribution/unlock";
import { markCuratorCampaignPaid } from "./curator-campaigns";

// Catch-up sweep for Monipay: the popup's verify callback and the gateway
// webhook are the normal capture paths, but if either is missed the money
// still lands in the bank. This re-verifies every unpaid Preem row against
// Monipay and marks the ones that were actually paid.
//
// Distribution unlocks rotate their reference on re-initialize, so the ref
// that was paid often lives in `previous_references` rather than the live
// `reference` column -- both are checked. Every mark helper is idempotent and
// amount-guarded, so re-running the sweep is safe.

const BATCH_SIZE = 5;
const MAX_ROWS = 200;

type Item = {
  kind: "purchase" | "ticket" | "gift" | "merch" | "unlock" | "campaign";
  ref: string;
  extras: string[];
  amountKobo: number;
};

export type SweepResult = {
  scanned: number;
  verifiedPaid: number;
  marked: number;
  shortPaid: number;
  errors: number;
  details: string[];
};

type RowBase = {
  reference?: string;
  paystack_ref?: string;
  amount_kobo: number;
  previous_references?: string[] | null;
  gateway?: string | null;
};

async function loadRows(admin: SupabaseClient): Promise<Item[]> {
  const unpaid = ["pending", "failed"];
  const [purchases, tickets, gifts, merch, unlocks, campaigns] = await Promise.all([
    admin.from("purchases").select("paystack_ref,amount_kobo,gateway").eq("gateway", "monipay").in("status", unpaid).limit(MAX_ROWS),
    admin.from("show_tickets").select("paystack_ref,amount_kobo,gateway").eq("gateway", "monipay").in("status", unpaid).limit(MAX_ROWS),
    admin.from("gifts").select("paystack_ref,amount_kobo,gateway").eq("gateway", "monipay").in("status", unpaid).limit(MAX_ROWS),
    admin.from("merch_orders").select("paystack_ref,amount_kobo,gateway").eq("gateway", "monipay").in("status", unpaid).limit(MAX_ROWS),
    admin.from("distribution_unlocks").select("reference,amount_kobo,previous_references").eq("status", "pending").limit(MAX_ROWS),
    admin.from("curator_campaigns").select("payment_reference,fee_kobo,previous_payment_references").eq("payment_status", "unpaid").eq("payment_gateway", "monipay").limit(MAX_ROWS),
  ]);

  const items: Item[] = [];
  const add = (rows: RowBase[] | null, kind: Item["kind"]) => {
    for (const row of rows ?? []) {
      const ref = row.paystack_ref ?? row.reference;
      if (!ref) continue;
      items.push({
        kind,
        ref,
        extras: Array.isArray(row.previous_references) ? row.previous_references : [],
        amountKobo: row.amount_kobo,
      });
    }
  };

  add(purchases.data as RowBase[] | null, "purchase");
  add(tickets.data as RowBase[] | null, "ticket");
  add(gifts.data as RowBase[] | null, "gift");
  add(merch.data as RowBase[] | null, "merch");
  add(unlocks.data as RowBase[] | null, "unlock");
  add(
    (campaigns.data ?? []).map((c) => ({
      reference: c.payment_reference,
      amount_kobo: c.fee_kobo,
      previous_references: c.previous_payment_references,
    })) as RowBase[],
    "campaign",
  );

  return items.slice(0, MAX_ROWS);
}

async function markPaid(admin: SupabaseClient, item: Item, ref: string, gross: number) {
  switch (item.kind) {
    case "purchase": return markPurchaseSuccess(admin, ref, gross);
    case "ticket": return markShowTicketSuccess(admin, ref, gross);
    case "gift": return markGiftSuccess(admin, ref, gross);
    case "merch": return markMerchOrderSuccess(admin, ref, gross);
    case "unlock": return markDistributionUnlockSuccess(admin, ref, gross);
    case "campaign": return markCuratorCampaignPaid(admin, ref, gross);
  }
}

export async function sweepMonipayPending(admin: SupabaseClient): Promise<SweepResult> {
  const items = await loadRows(admin);
  const result: SweepResult = {
    scanned: items.length,
    verifiedPaid: 0,
    marked: 0,
    shortPaid: 0,
    errors: 0,
    details: [],
  };

  // Bounded concurrency keeps Monipay from rate-limiting a large sweep.
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (item) => {
        for (const ref of [item.ref, ...item.extras]) {
          try {
            const tx = await verifyTransaction(ref);
            if (tx.status !== "success") continue;
            const gross = monipayCollected(tx);
            if (gross < item.amountKobo) {
              result.shortPaid++;
              result.details.push(`short: ${ref} paid ${gross} < ${item.amountKobo}`);
              break;
            }
            result.verifiedPaid++;
            const out = await markPaid(admin, item, ref, gross);
            if (out) {
              result.marked++;
              result.details.push(`marked ${item.kind}: ${ref} ₦${(gross / 100).toFixed(2)}`);
            }
            break;
          } catch {
            // 404 simply means this reference isn't a Monipay transaction
            // (another gateway or a typo). Nothing to mark.
          }
        }
      }),
    );
  }

  return result;
}
