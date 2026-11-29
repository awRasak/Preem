import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claimGatewayPayment } from "./payment-dedup";

function fakeSupabase(response: {
  data?: { reference: string }[] | null;
  error?: { message: string } | null;
}) {
  const select = vi.fn().mockResolvedValue(response);
  const upsert = vi.fn().mockReturnValue({ select });
  const from = vi.fn().mockReturnValue({ upsert });
  return { from } as unknown as SupabaseClient;
}

describe("claimGatewayPayment", () => {
  it("returns true for the first claim of a reference", async () => {
    await expect(
      claimGatewayPayment(
        fakeSupabase({ data: [{ reference: "preem_1" }] }),
        "paystack",
        "preem_1",
        100000,
      ),
    ).resolves.toBe(true);
  });

  it("returns false for a replayed reference", async () => {
    await expect(
      claimGatewayPayment(fakeSupabase({ data: [] }), "squad", "preem_1"),
    ).resolves.toBe(false);
  });

  it("fails closed when the ledger is unavailable", async () => {
    await expect(
      claimGatewayPayment(
        fakeSupabase({ error: { message: "permission denied" } }),
        "monipay",
        "preem_1",
      ),
    ).rejects.toThrow("Payment ledger unavailable");
  });
});
