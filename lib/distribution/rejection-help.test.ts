import { describe, expect, it } from "vitest";
import { rejectionGuide } from "./rejection-help";

describe("rejectionGuide", () => {
  it("maps artwork notes to cover art steps", () => {
    expect(rejectionGuide("Artwork missing.").title).toBe("Cover art needs fixing");
  });

  it("maps bracket/version notes to title steps", () => {
    expect(rejectionGuide("Title must not include version too, brackets").title).toBe(
      "Title has brackets or version info",
    );
  });

  it("maps single-word copyright notes to the rights holder step", () => {
    expect(rejectionGuide("Copyright holder is a single word").title).toBe(
      "Rights holder name needs fixing",
    );
  });

  it("maps missing track metadata", () => {
    expect(rejectionGuide("Track metadata is missing.").title).toBe("Track details are incomplete");
  });

  it("falls back to the raw note for unknown reasons", () => {
    const guide = rejectionGuide("Something unexpected");
    expect(guide.steps[0]).toContain("Something unexpected");
  });

  it("handles a missing reason", () => {
    expect(rejectionGuide(null).steps[0]).toContain("Contact Preem support");
  });
});
