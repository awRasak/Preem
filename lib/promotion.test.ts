import { describe, expect, it } from "vitest";
import { validateCampaignInput } from "./promotion";

const base = { budgetNaira: 10_000, durationDays: 7, headline: "New single out now" };

describe("validateCampaignInput", () => {
  it("converts a valid naira budget to kobo", () => {
    expect(validateCampaignInput(base)).toEqual({
      ok: true,
      budgetKobo: 1_000_000,
      durationDays: 7,
      headline: "New single out now",
    });
  });

  it("rejects budgets below the minimum and above the maximum", () => {
    expect(validateCampaignInput({ ...base, budgetNaira: 4_999 })).toMatchObject({ ok: false });
    expect(validateCampaignInput({ ...base, budgetNaira: 1_000_001 })).toMatchObject({ ok: false });
  });

  it("rejects non-whole budgets", () => {
    expect(validateCampaignInput({ ...base, budgetNaira: 5_000.5 })).toMatchObject({ ok: false });
  });

  it("limits the duration to 1 to 30 days", () => {
    expect(validateCampaignInput({ ...base, durationDays: 0 })).toMatchObject({ ok: false });
    expect(validateCampaignInput({ ...base, durationDays: 31 })).toMatchObject({ ok: false });
    expect(validateCampaignInput({ ...base, durationDays: 30 })).toMatchObject({ ok: true });
  });

  it("requires a headline and trims extra spaces", () => {
    expect(validateCampaignInput({ ...base, headline: "   " })).toMatchObject({ ok: false });
    expect(validateCampaignInput({ ...base, headline: "  New   single  " })).toMatchObject({
      ok: true,
      headline: "New single",
    });
    expect(validateCampaignInput({ ...base, headline: "x".repeat(121) })).toMatchObject({ ok: false });
  });
});
