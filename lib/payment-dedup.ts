import type { SupabaseClient } from "@supabase/supabase-js";

export type Gateway = "paystack" | "squad" | "monipay";

// A webhook is a trigger, not proof that this payment was already handled.
// Claim the reference atomically before marking any row: duplicates and
// replays (the same payment re-sent with a different target) find the row
// already claimed and are ignored. Fail closed if the ledger is unavailable.
export async function claimGatewayPayment(
  admin: SupabaseClient,
  gateway: Gateway,
  reference: string,
  amountKobo?: number,
): Promise<boolean> {
  const { data, error } = await admin
    .from("processed_payments")
    .upsert(
      {
        gateway,
        reference,
        amount_kobo: typeof amountKobo === "number" ? amountKobo : null,
      },
      { onConflict: "gateway,reference", ignoreDuplicates: true },
    )
    .select("reference");

  if (error) throw new Error(`Payment ledger unavailable: ${error.message}`);
  return Boolean(data?.length);
}
