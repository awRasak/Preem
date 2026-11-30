import { beforeEach, describe, expect, it, vi } from "vitest";

import { tunearoProvider } from "./tunearo";

type Call = { url: string; init?: RequestInit };

function mockFetch(handler: (call: Call) => unknown) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      json: async () => handler({ url, init }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

describe("Tunearo asset attachment", () => {
  beforeEach(() => {
    process.env.TUNEARO_API_KEY = "test-key";
    vi.restoreAllMocks();
  });

  it("returns storage paths and registers them on release/track", async () => {
    const calls = mockFetch(({ url }) => {
      if (url.endsWith("/artwork-upload-url")) {
        return { upload_url: "https://upload.test/art", path: "user/art.jpg" };
      }
      if (url.endsWith("/audio-upload-url")) {
        return { upload_url: "https://upload.test/audio", path: "user/audio.wav" };
      }
      return {};
    });

    const art = await tunearoProvider.artworkUploadUrl("rel-1");
    expect(art).toEqual({ uploadUrl: "https://upload.test/art", path: "user/art.jpg" });
    await tunearoProvider.attachArtwork("rel-1", art.path);
    expect(calls.at(-1)).toMatchObject({
      url: expect.stringMatching(/\/releases\/rel-1$/),
      init: expect.objectContaining({ method: "PATCH" }),
    });
    expect(JSON.parse(String(calls.at(-1)?.init?.body))).toEqual({
      cover_artwork_url: "user/art.jpg",
    });

    const audio = await tunearoProvider.audioUploadUrl("rel-1", "track-1");
    expect(audio).toEqual({ uploadUrl: "https://upload.test/audio", path: "user/audio.wav" });
    await tunearoProvider.attachAudio("rel-1", "track-1", audio.path);
    expect(calls.at(-1)).toMatchObject({
      url: expect.stringMatching(/\/releases\/rel-1\/tracks\/track-1\/audio-complete$/),
      init: expect.objectContaining({ method: "POST" }),
    });
    expect(JSON.parse(String(calls.at(-1)?.init?.body))).toEqual({ path: "user/audio.wav" });
  });
});
