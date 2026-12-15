import { describe, expect, it } from "vitest";
import { validateCuratorApplication, curatorPlatformLabel } from "./curator-marketplace";

const valid = {
  name: "Adaeze Okafor",
  email: "adaeze@example.com",
  playlist_name: "Naija Street Pop",
  playlist_url: "https://open.spotify.com/playlist/abc123",
  platform: "spotify",
  genre: "Afrobeats",
  followers_count: 15000,
  rate_naira: 10000,
};

describe("validateCuratorApplication", () => {
  it("accepts a complete application", () => {
    expect(validateCuratorApplication(valid)).toMatchObject({ ok: true });
  });

  it("requires a rate per placement", () => {
    expect(validateCuratorApplication({ ...valid, rate_naira: 0 })).toMatchObject({ ok: false });
    expect(validateCuratorApplication({ ...valid, rate_naira: undefined })).toMatchObject({ ok: false });
  });

  it("rejects a bad email", () => {
    expect(validateCuratorApplication({ ...valid, email: "nope" })).toMatchObject({ ok: false });
  });

  it("rejects a playlist URL without http(s)", () => {
    expect(
      validateCuratorApplication({ ...valid, playlist_url: "open.spotify.com/playlist/x" }),
    ).toMatchObject({ ok: false });
  });

  it("rejects an unknown platform", () => {
    expect(validateCuratorApplication({ ...valid, platform: "myspace" })).toMatchObject({ ok: false });
  });

  it("rejects negative or absurd follower counts", () => {
    expect(validateCuratorApplication({ ...valid, followers_count: -1 })).toMatchObject({ ok: false });
    expect(validateCuratorApplication({ ...valid, followers_count: 99_000_000 })).toMatchObject({ ok: false });
  });

  it("rejects non-integer follower counts", () => {
    expect(validateCuratorApplication({ ...valid, followers_count: 10.5 })).toMatchObject({ ok: false });
  });
});

describe("curatorPlatformLabel", () => {
  it("labels known platforms", () => {
    expect(curatorPlatformLabel("apple_music")).toBe("Apple Music");
  });
});
