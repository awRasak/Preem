/* eslint-disable @typescript-eslint/no-explicit-any -- minimal Supabase fake */
import { describe, expect, it } from "vitest";
import {
  distributionCostKobo,
  getDistributionCreditBalance,
  recordDistributionPurchase,
  reserveDistributionFunds,
} from "./credits";

function fakeAdmin(entries: Record<string, any> = {}) {
  const upserts: { table: string; rows: any[]; options: any }[] = [];
  const admin = {
    from(table: string) {
      return {
        upsert(row: any, options: any) {
          upserts.push({ table, rows: [row], options });
          return Promise.resolve({ error: null });
        },
        select() {
          return {
            order() {
              return {
                limit() {
                  return Promise.resolve({
                    data: Object.entries(entries).map(([id, row]) => ({ id, ...row })),
                    error: null,
                  });
                },
              };
            },
          };
        },
      };
    },
  };
  return { admin: admin as any, upserts };
}

describe("distribution cost ledger", () => {
  it("prices the distributor cost at $0.50 per track", () => {
    expect(distributionCostKobo(1500, 3)).toBe(225_000);
  });

  it("uses one idempotent reserve per drop", async () => {
    const { admin, upserts } = fakeAdmin();
    await reserveDistributionFunds({
      admin,
      dropId: "drop-1",
      source: "paid",
      trackCount: 2,
      ngnPerUsd: 1500,
    });
    expect(upserts[0]).toMatchObject({
      table: "distribution_credit_entries",
      rows: [{ reference: "reserve:drop-1", kind: "reserve", cash_kobo: 150_000 }],
      options: { onConflict: "reference", ignoreDuplicates: true },
    });
  });

  it("records credit purchases with a stable reference", async () => {
    const { admin, upserts } = fakeAdmin();
    expect(
      await recordDistributionPurchase({
        admin,
        reference: " txn-1 ",
        amountKobo: 1_000_000,
        credits: 20,
      }),
    ).toBe(true);
    expect(upserts[0].rows[0]).toMatchObject({
      reference: "purchase:txn-1",
      cash_kobo: -1_000_000,
      credits: 20,
    });
  });

  it("computes cash and credit balances from ledger entries", async () => {
    const { admin } = fakeAdmin({
      r1: { kind: "reserve", cash_kobo: 150_000, credits: 0 },
      p1: { kind: "purchase", cash_kobo: -100_000, credits: 20 },
      s1: { kind: "spend", cash_kobo: 0, credits: -3 },
    });
    const balance = await getDistributionCreditBalance(admin);
    expect(balance.available).toBe(true);
    expect(balance.cashReservedKobo).toBe(150_000);
    expect(balance.cashSpentKobo).toBe(100_000);
    expect(balance.cashAvailableKobo).toBe(50_000);
    expect(balance.creditsPurchased).toBe(20);
    expect(balance.creditsSpent).toBe(3);
    expect(balance.creditsAvailable).toBe(17);
  });
});
