import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/email", () => ({ sendGiftShoutoutEmail: vi.fn(async () => {}) }));

import { sendGiftShoutoutEmail } from "@/lib/email";
import { DEFAULT_SHOUTOUT_MESSAGE, sendGiftShoutout } from "./gift-shoutout";

const baseGift = {
  id: "g1",
  status: "success",
  fan_email: "fan@example.com",
  fan_name: "Fan",
  shoutout_sent_at: null,
  artists: { stage_name: "Rei and Roses", thank_you_text: null },
};

function fakeAdmin(gift: unknown, claimed = true) {
  const claimChain = {
    eq: () => claimChain,
    is: () => claimChain,
    select: () => claimChain,
    maybeSingle: async () => ({ data: claimed ? { id: "g1" } : null }),
  };
  return {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: gift }) }) }),
      update: () => claimChain,
    }),
  } as never;
}

describe("sendGiftShoutout", () => {
  beforeEach(() => {
    vi.mocked(sendGiftShoutoutEmail).mockClear();
  });

  it("does not send twice", async () => {
    const result = await sendGiftShoutout(
      fakeAdmin({ ...baseGift, shoutout_sent_at: "2026-12-01T00:00:00Z" }),
      "g1",
    );
    expect(result).toEqual({ ok: false, error: "Shout-out already sent" });
    expect(sendGiftShoutoutEmail).not.toHaveBeenCalled();
  });

  it("sends the artist's own thank-you text when they have one", async () => {
    const gift = { ...baseGift, artists: { stage_name: "Rei and Roses", thank_you_text: "Asante sana!" } };
    const result = await sendGiftShoutout(fakeAdmin(gift), "g1");
    expect(result).toEqual({ ok: true });
    expect(sendGiftShoutoutEmail).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Asante sana!", artistName: "Rei and Roses" }),
    );
  });

  it("falls back to the neutral default when the artist has no text", async () => {
    await sendGiftShoutout(fakeAdmin(baseGift), "g1");
    expect(sendGiftShoutoutEmail).toHaveBeenCalledWith(
      expect.objectContaining({ message: DEFAULT_SHOUTOUT_MESSAGE }),
    );
  });

  it("refuses gifts that are not paid", async () => {
    const result = await sendGiftShoutout(fakeAdmin({ ...baseGift, status: "pending" }), "g1");
    expect(result.ok).toBe(false);
    expect(sendGiftShoutoutEmail).not.toHaveBeenCalled();
  });
});
