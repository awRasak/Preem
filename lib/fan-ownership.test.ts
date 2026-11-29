import { describe, it, expect } from "vitest";
import { purchaseMatchesIdentity } from "./fan-ownership";

const user = { kind: "user" as const, userId: "u-1", email: "fan@example.com" };
const phone = {
  kind: "phone" as const,
  session: { phone: "+2348000000000", email: "fan@example.com" },
};

describe("purchaseMatchesIdentity", () => {
  it("matches by user id", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: "u-1", fan_email: "other@example.com", fan_phone: null },
        user,
      ),
    ).toBe(true);
  });

  it("matches by verified session email when fan_user_id is empty", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: null, fan_email: "FAN@example.com", fan_phone: "+234999" },
        user,
      ),
    ).toBe(true);
  });

  it("does not match when neither user id nor email aligns", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: "u-2", fan_email: "stranger@example.com", fan_phone: "+234999" },
        user,
      ),
    ).toBe(false);
  });

  it("does not let a user identity claim via phone alone", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: null, fan_email: null, fan_phone: "+2348000000000" },
        user,
      ),
    ).toBe(false);
  });

  it("phone session requires both phone and email halves", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: null, fan_email: "fan@example.com", fan_phone: "+2348000000000" },
        phone,
      ),
    ).toBe(true);
  });

  it("phone session fails when only phone matches", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: null, fan_email: "other@example.com", fan_phone: "+2348000000000" },
        phone,
      ),
    ).toBe(false);
  });

  it("phone session fails when only email matches", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: null, fan_email: "fan@example.com", fan_phone: "+2347777777777" },
        phone,
      ),
    ).toBe(false);
  });

  it("phone session is case-insensitive on email", () => {
    expect(
      purchaseMatchesIdentity(
        { fan_user_id: null, fan_email: "FAN@Example.COM", fan_phone: "+2348000000000" },
        phone,
      ),
    ).toBe(true);
  });
});
