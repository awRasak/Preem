import { describe, expect, it } from "vitest";
import { buildChecklist } from "./checklist";

describe("buildChecklist", () => {
  it("is ready when there are no issues and the artist is approved", () => {
    const { ready, items } = buildChecklist({ issues: [], artistApproved: true });
    expect(ready).toBe(true);
    expect(items.every((i) => i.ok)).toBe(true);
  });

  it("marks only the affected item as failing", () => {
    const { ready, items } = buildChecklist({
      issues: [{ code: "rights_holder", message: "Add your full legal name." }],
      artistApproved: true,
    });
    expect(ready).toBe(false);
    expect(items.find((i) => i.key === "rights")).toMatchObject({ ok: false, messages: ["Add your full legal name."] });
    expect(items.find((i) => i.key === "artwork")?.ok).toBe(true);
  });

  it("groups artwork codes under the cover art item", () => {
    const { items } = buildChecklist({
      issues: [{ code: "artwork_too_small", message: "Too small." }],
      artistApproved: true,
    });
    expect(items.find((i) => i.key === "artwork")).toMatchObject({ ok: false, messages: ["Too small."] });
  });

  it("fails the artist item when the account isn't approved", () => {
    const { ready, items } = buildChecklist({ issues: [], artistApproved: false });
    expect(ready).toBe(false);
    expect(items.find((i) => i.key === "artist")?.ok).toBe(false);
  });
});
