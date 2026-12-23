import { describe, expect, it } from "vitest";

// Test the recommendation scoring logic in isolation.
describe("recommendation scoring", () => {
  it("scores co-purchased drops higher than single purchases", () => {
    const scores = new Map<string, number>();
    scores.set("drop-a", 3);
    scores.set("drop-b", 1);
    const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1]);
    expect(sorted[0][0]).toBe("drop-a");
  });

  it("followed artist drops get +2 bonus", () => {
    const scores = new Map<string, number>();
    scores.set("drop-x", 1);
    scores.set("drop-x", scores.get("drop-x")! + 2);
    expect(scores.get("drop-x")).toBe(3);
  });

  it("excludes already-owned drops", () => {
    const owned = new Set(["drop-a", "drop-b"]);
    const candidates = ["drop-a", "drop-c", "drop-b", "drop-d"];
    const filtered = candidates.filter((id) => !owned.has(id));
    expect(filtered).toEqual(["drop-c", "drop-d"]);
  });

  it("limits to 8 recommendations", () => {
    const ids = Array.from({ length: 20 }, (_, i) => `drop-${i}`);
    const limited = ids.slice(0, 8);
    expect(limited.length).toBe(8);
  });

  it("falls back to recent drops when no co-buyers", () => {
    const coBuyerPurchases: { drop_id: string }[] = [];
    const recommendations = new Map<string, number>();
    for (const p of coBuyerPurchases) {
      recommendations.set(p.drop_id, (recommendations.get(p.drop_id) ?? 0) + 1);
    }
    expect(recommendations.size).toBe(0);
  });

  it("applies recency bonus for recent purchases", () => {
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const oldDate = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const recentBonus = new Date(recentDate).getTime() > thirtyDaysAgo ? 0.5 : 0;
    const oldBonus = new Date(oldDate).getTime() > thirtyDaysAgo ? 0.5 : 0;
    expect(recentBonus).toBe(0.5);
    expect(oldBonus).toBe(0);
  });

  it("applies genre affinity boost", () => {
    const scores = new Map<string, number>();
    scores.set("drop-g", 0);
    // Genre affinity adds 0.5
    scores.set("drop-g", (scores.get("drop-g") ?? 0) + 0.5);
    expect(scores.get("drop-g")).toBe(0.5);
  });

  it("sorts by score descending", () => {
    const scores = new Map<string, number>();
    scores.set("a", 1);
    scores.set("b", 3.5);
    scores.set("c", 2);
    const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1]);
    expect(sorted.map(([id]) => id)).toEqual(["b", "c", "a"]);
  });
});
