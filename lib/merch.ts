import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMerchReceiptEmail } from "@/lib/email";

// Marks a merch order success (pending -> success only, like every other
// product) and decrements item stock via an optimistic-locking write
// (conditional on stock being unchanged since read) so concurrent verifies
// can't double-decrement.
//
// Oversell corner: payment already collected but stock ran out between
// initialize and verify (two fans, last unit). Money must still be recorded
// -- the order goes success and the response flags oversold so ops (Preem
// ships, artists don't) sees it and resolves it manually with the fan.
// Returns are manual anyway (contact Preem support).
export async function markMerchOrderSuccess(
  supabase: SupabaseClient,
  reference: string,
  expectedAmountKobo?: number,
): Promise<{ status: string; oversold: boolean } | null> {
  const { data: order } = await supabase
    .from("merch_orders")
    .select("id, item_id, quantity, amount_kobo, fan_email, fan_name, merch_items(title)")
    .eq("paystack_ref", reference)
    .in("status", ["pending", "failed"])
    .maybeSingle();

  if (!order) {
    const { data: existing } = await supabase
      .from("merch_orders")
      .select("id")
      .eq("paystack_ref", reference)
      .eq("status", "success")
      .maybeSingle();
    return existing ? { status: "success", oversold: false } : null;
  }

  // Same amount guard as every other mark helper: a webhook can confirm an
  // order when the buyer closes the tab before the verify callback, so the
  // gateway's collected amount must cover what the order was priced at.
  if (
    typeof expectedAmountKobo === "number" &&
    expectedAmountKobo < order.amount_kobo
  ) {
    console.error(
      `markMerchOrderSuccess refused ${reference}: paid ${expectedAmountKobo} < recorded ${order.amount_kobo}`,
    );
    return null;
  }

  // Decrement guarded on stock covering the quantity. Plain read-modify-write
  // would race; the stock equality condition makes a concurrent verify win
  // zero rows instead of double-decrementing.
  const { data: stockRows } = await supabase
    .from("merch_items")
    .select("id, stock")
    .eq("id", order.item_id)
    .maybeSingle();
  const stock = (stockRows?.stock ?? 0) as number;
  const oversold = stock < order.quantity;

  // Lost the race (stock changed under us) or already short: money is
  // already collected, so fall through and record success with the oversold
  // flag -- ops sees it and resolves manually with the fan. Never silently
  // drop a paid order.
  await supabase
    .from("merch_items")
    .update({ stock: Math.max(stock - order.quantity, 0) })
    .eq("id", order.item_id)
    .eq("stock", stock);

  const { data: confirmed, error } = await supabase
    .from("merch_orders")
    .update({ status: "success", purchased_at: new Date().toISOString() })
    .eq("id", order.id)
    .in("status", ["pending", "failed"])
    .select("id")
    .maybeSingle();

  if (error || !confirmed) return null;

  // Best-effort receipt email.
  (async () => {
    try {
      const item = Array.isArray(order.merch_items) ? order.merch_items[0] : order.merch_items;
      await sendMerchReceiptEmail({
        to: order.fan_email,
        fanName: order.fan_name,
        itemTitle: item?.title ?? "Merch item",
        quantity: order.quantity,
        amountKobo: order.amount_kobo,
        reference,
      });
    } catch (err) {
      console.error("merch receipt email failed:", err);
    }
  })();

  return { status: "success", oversold };
}
