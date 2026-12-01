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

describe("Tunearo release reuse", () => {
  beforeEach(() => {
    process.env.TUNEARO_API_KEY = "test-key";
    vi.restoreAllMocks();
  });

  const input = {
    title: "Test Single",
    artistName: "Test Artist",
    releaseType: "Single" as const,
    genre: "Afrobeats",
    releaseDate: "2026-12-01",
    labelName: "Preem",
    copyrightYear: 2026,
    rightsHolderName: "Preem",
    tracks: [],
  };

  it("reads a release snapshot with status, cover and tracks", async () => {
    mockFetch(() => ({
      release: { status: "rejected", cover_artwork_url: "user/art.jpg" },
      tracks: [
        { id: "t1", position: 1, title: "Song", audio_file_url: "user/song.wav" },
        { id: "t2", position: 2, title: "No Audio", audio_file_url: null },
      ],
    }));

    await expect(tunearoProvider.getRelease("rel-1")).resolves.toEqual({
      status: "rejected",
      hasArtwork: true,
      tracks: [
        { id: "t1", position: 1, title: "Song", hasAudio: true },
        { id: "t2", position: 2, title: "No Audio", hasAudio: false },
      ],
    });
  });

  it("returns null when the provider release is gone", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({ error: "Release not found" }),
      })),
    );

    await expect(tunearoProvider.getRelease("missing")).resolves.toBeNull();
  });

  it("patches release/track metadata and deletes stale tracks", async () => {
    const calls = mockFetch(() => ({}));

    await tunearoProvider.updateRelease("rel-1", input);
    await tunearoProvider.updateTrack("rel-1", "t1", {
      title: "Song",
      trackNumber: 1,
      artistName: "Test Artist",
    });
    await tunearoProvider.deleteTrack("rel-1", "t1");

    expect(calls.map((c) => `${c.init?.method} ${c.url.split("/api/public/v1")[1]}`)).toEqual([
      "PATCH /releases/rel-1",
      "PATCH /releases/rel-1/tracks/t1",
      "DELETE /releases/rel-1/tracks/t1",
    ]);
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({
      title: "Test Single",
      primary_artist_name: "Test Artist",
      release_date: "2026-12-01",
    });
    expect(JSON.parse(String(calls[1].init?.body))).toMatchObject({
      title: "Song",
      track_number: 1,
      primary_artist_name: "Test Artist",
    });
  });
});
