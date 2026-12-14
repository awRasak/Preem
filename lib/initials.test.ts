import { describe, expect, it } from "vitest";
import { initialsFor } from "./initials";

describe("initialsFor", () => {
  it("uses the first letter of the first and last word", () => {
    expect(initialsFor("Adaeze Okafor")).toBe("AO");
  });

  it("uses the first two characters of a single word", () => {
    expect(initialsFor("Juniquest")).toBe("JU");
  });

  it("never splits an emoji into a lone surrogate", () => {
    const result = initialsFor("🙏 Papa Bless");
    expect(result).toBe("PB");
    expect(result).not.toMatch(/[\uD800-\uDFFF]/);
  });

  it("returns a placeholder for an empty name", () => {
    expect(initialsFor("   ")).toBe("?");
  });
});
