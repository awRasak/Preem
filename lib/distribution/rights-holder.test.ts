import { describe, expect, it } from "vitest";
import { validateRightsHolderName } from "./rights-holder";

describe("validateRightsHolderName", () => {
  it("accepts a full legal name and collapses spacing", () => {
    expect(validateRightsHolderName("  Adaeze   Okafor ")).toEqual({ ok: true, value: "Adaeze Okafor" });
  });

  it("accepts names with apostrophes, dots and hyphens", () => {
    expect(validateRightsHolderName("Ng'ang'a Mary-Jane")).toMatchObject({ ok: true });
    expect(validateRightsHolderName("J. Doe Ltd")).toMatchObject({ ok: true });
  });

  it("rejects a single word", () => {
    expect(validateRightsHolderName("Preem")).toMatchObject({ ok: false });
  });

  it("rejects empty input", () => {
    expect(validateRightsHolderName("   ")).toMatchObject({ ok: false });
    expect(validateRightsHolderName(null)).toMatchObject({ ok: false });
  });

  it("rejects digits and symbols", () => {
    expect(validateRightsHolderName("Ada Okafor 2")).toMatchObject({ ok: false });
    expect(validateRightsHolderName("Ada @Okafor")).toMatchObject({ ok: false });
  });
});
