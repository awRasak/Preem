import { describe, expect, it } from "vitest";
import { artistTotalKobo, preemMarkupKobo, validCuratorRate } from "./curator-pricing";

describe("curator pricing", () => {
  it("adds a 20% markup on the curator's rate", () => {
    // ₦10,000 rate = 1,000,000 kobo -> artist pays ₦12,000
    expect(artistTotalKobo(1_000_000)).toBe(1_200_000);
    expect(preemMarkupKobo(1_000_000)).toBe(200_000);
  });

  it("rounds to whole kobo", () => {
    expect(artistTotalKobo(333)).toBe(400);
    expect(preemMarkupKobo(333)).toBe(67);
  });

  it("only accepts positive whole-kobo rates", () => {
    expect(validCuratorRate(100_000)).toBe(true);
    expect(validCuratorRate(0)).toBe(false);
    expect(validCuratorRate(-5)).toBe(false);
    expect(validCuratorRate(10.5)).toBe(false);
    expect(validCuratorRate(null)).toBe(false);
  });
});
