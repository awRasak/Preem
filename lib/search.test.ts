import { describe, it, expect } from "vitest";
import { normalizeSearch, searchTokens, matchesQuery, rowMatchesQuery } from "./search";

describe("search", () => {
  it("folds diacritics", () => {
    expect(normalizeSearch("Kútì")).toBe("kuti");
  });
  it("tokenizes on whitespace", () => {
    expect(searchTokens("  Lagos   Burna  ")).toEqual(["lagos", "burna"]);
  });
  it("requires every token to match", () => {
    expect(matchesQuery("Burna Boy live in Lagos", "lagos burna")).toBe(true);
    expect(matchesQuery("Burna Boy live in Lagos", "lagos wizkid")).toBe(false);
  });
  it("empty query matches everything", () => {
    expect(matchesQuery("anything", "")).toBe(true);
    expect(matchesQuery("anything", "   ")).toBe(true);
  });
  it("rowMatchesQuery combines fields", () => {
    expect(rowMatchesQuery(["Show Title", null, "Lagos", "Burna"], "burna lagos")).toBe(true);
    expect(rowMatchesQuery(["Show Title", null, "Lagos", "Burna"], "abuja")).toBe(false);
  });
});
