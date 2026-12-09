import sharp from "sharp";
import { beforeEach, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const provider = {
    name: "fake",
    createRelease: vi.fn(async () => ({ externalId: "rel-1" })),
    getRelease: vi.fn(),
    updateRelease: vi.fn(async () => {}),
    updateTrack: vi.fn(async () => {}),
    deleteTrack: vi.fn(async () => {}),
    artworkUploadUrl: vi.fn(async () => ({
      uploadUrl: "https://upload.test/art",
      path: "user/art.jpg",
    })),
    attachArtwork: vi.fn(async () => {}),
    addTrack: vi.fn(async () => ({ trackId: "track-1", isrc: "ISRC1" })),
    audioUploadUrl: vi.fn(async () => ({
      uploadUrl: "https://upload.test/audio",
      path: "user/audio.wav",
    })),
    attachAudio: vi.fn(async () => {}),
    submit: vi.fn(async () => {}),
    status: vi.fn(),
    royalties: vi.fn(),
  };
  return { provider };
});

vi.mock("./tunearo", () => ({ getProvider: () => state.provider }));

import { submitDropForDistribution } from "./submit";

let validPng: Uint8Array;
beforeAll(async () => {
  validPng = new Uint8Array(
    await sharp({
      create: { width: 1500, height: 1500, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .png()
      .toBuffer(),
  );
});

function bytes(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.close();
    },
  });
}

const drop: Parameters<typeof submitDropForDistribution>[0]["drop"] = {
  id: "drop-1",
  title: "Test Single",
  release_type: "single",
  genre: "afrobeats",
  window_end: null,
  artwork_path: "https://cdn.test/art.png",
  artist: { stage_name: "Test Artist" },
};

const track: Parameters<typeof submitDropForDistribution>[0]["tracks"][number] = {
  id: "t1",
  title: "Test Single",
  track_number: 1,
  audio_file_path: "user/audio.mp3",
  collaborators: null,
  lyrics: null,
  lyrics_lrc: null,
};

describe("submitDropForDistribution asset attachment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200 })),
    );
  });

  it("attaches uploaded artwork and audio keys before submitting for review", async () => {
    const onTrackAdded = vi.fn(async () => {});

    await submitDropForDistribution({
      drop,
      tracks: [track],
      rightsHolderName: "Ada Obi Holdings Ltd",
      artworkBytes: async () => ({ stream: bytes(), path: "https://cdn.test/art.png" }),
      audioBytesFor: async () => ({ stream: bytes(), path: "user/audio.mp3" }),
      onTrackAdded,
    });

    // Both assets were PUT to the signed URLs...
    expect(fetch).toHaveBeenCalledTimes(2);
    // ...and, critically, their storage keys were registered on the release.
    expect(state.provider.attachArtwork).toHaveBeenCalledWith("rel-1", "user/art.jpg");
    expect(state.provider.attachAudio).toHaveBeenCalledWith("rel-1", "track-1", "user/audio.wav");
    expect(onTrackAdded).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t1" }),
      { trackId: "track-1", isrc: "ISRC1" },
    );
    expect(state.provider.submit).toHaveBeenCalledWith("rel-1");
  });

  it("persists the provider release id as soon as the draft is created", async () => {
    const onReleaseCreated = vi.fn(async () => {});

    await submitDropForDistribution({
      drop,
      tracks: [track],
      rightsHolderName: "Ada Obi Holdings Ltd",
      artworkBytes: async () => ({ stream: bytes(), path: "https://cdn.test/art.png" }),
      audioBytesFor: async () => ({ stream: bytes(), path: "user/audio.mp3" }),
      onReleaseCreated,
    });

    expect(onReleaseCreated).toHaveBeenCalledWith("rel-1");
    expect(onReleaseCreated.mock.invocationCallOrder[0]).toBeLessThan(
      state.provider.attachArtwork.mock.invocationCallOrder[0],
    );
  });

  it("refuses to submit a drop without a cover, before creating a release", async () => {
    await expect(
      submitDropForDistribution({
        drop: { ...drop, artwork_path: null },
        tracks: [track],
        rightsHolderName: "Ada Obi Holdings Ltd",
        artworkBytes: async () => ({ stream: bytes(), path: "x" }),
        audioBytesFor: async () => ({ stream: bytes(), path: "x" }),
      }),
    ).rejects.toThrow(/cover artwork/i);

    expect(state.provider.createRelease).not.toHaveBeenCalled();
  });

  it("refuses to submit when the cover can't be downloaded, before creating a release", async () => {
    await expect(
      submitDropForDistribution({
        drop,
        tracks: [track],
        rightsHolderName: "Ada Obi Holdings Ltd",
        artworkBytes: async () => null,
        audioBytesFor: async () => ({ stream: bytes(), path: "x" }),
      }),
    ).rejects.toThrow(/cover artwork/i);

    expect(state.provider.createRelease).not.toHaveBeenCalled();
  });

  it("refuses a track with no audio before creating a release", async () => {
    await expect(
      submitDropForDistribution({
        drop,
        tracks: [{ ...track, audio_file_path: null }],
        rightsHolderName: "Ada Obi Holdings Ltd",
        artworkBytes: async () => ({ stream: bytes(), path: "x" }),
        audioBytesFor: async () => null,
      }),
    ).rejects.toThrow(/audio file/i);

    expect(state.provider.createRelease).not.toHaveBeenCalled();
  });

  it("refuses an untitled track before creating a release", async () => {
    await expect(
      submitDropForDistribution({
        drop,
        tracks: [{ ...track, title: "  " }],
        rightsHolderName: "Ada Obi Holdings Ltd",
        artworkBytes: async () => ({ stream: bytes(), path: "x" }),
        audioBytesFor: async () => ({ stream: bytes(), path: "x" }),
      }),
    ).rejects.toThrow(/needs a title/i);

    expect(state.provider.createRelease).not.toHaveBeenCalled();
  });

  it("resumes a draft release on retry instead of creating another", async () => {
    state.provider.getRelease.mockResolvedValue({
      status: "draft",
      hasArtwork: true,
      tracks: [{ id: "existing-track", position: 1, title: "Test Single", hasAudio: false }],
    });
    const onReleaseCreated = vi.fn(async () => {});

    await submitDropForDistribution({
      drop,
      tracks: [track],
      rightsHolderName: "Ada Obi Holdings Ltd",
      artworkBytes: async () => ({ stream: bytes(), path: "https://cdn.test/art.png" }),
      audioBytesFor: async () => ({ stream: bytes(), path: "user/audio.mp3" }),
      onReleaseCreated,
      reuseExternalId: "rel-1",
    });

    expect(state.provider.createRelease).not.toHaveBeenCalled();
    expect(onReleaseCreated).not.toHaveBeenCalled();
    expect(state.provider.updateRelease).toHaveBeenCalledWith(
      "rel-1",
      expect.objectContaining({ title: "Test Single" }),
    );
    // The existing track keeps its provider id; no new track credit is spent.
    expect(state.provider.addTrack).not.toHaveBeenCalled();
    expect(state.provider.updateTrack).toHaveBeenCalledWith(
      "rel-1",
      "existing-track",
      expect.objectContaining({ trackNumber: 1, artistName: "Test Artist" }),
    );
    expect(state.provider.attachAudio).toHaveBeenCalledWith(
      "rel-1",
      "existing-track",
      "user/audio.wav",
    );
    expect(state.provider.submit).toHaveBeenCalledWith("rel-1");
  });

  it("removes tracks that no longer belong to the drop when resuming", async () => {
    state.provider.getRelease.mockResolvedValue({
      status: "rejected",
      hasArtwork: true,
      tracks: [
        { id: "keep-track", position: 1, title: "Test Single", hasAudio: true },
        { id: "stale-track", position: 2, title: "Deleted Song", hasAudio: true },
      ],
    });

    await submitDropForDistribution({
      drop,
      tracks: [track],
      rightsHolderName: "Ada Obi Holdings Ltd",
      artworkBytes: async () => ({ stream: bytes(), path: "https://cdn.test/art.png" }),
      audioBytesFor: async () => ({ stream: bytes(), path: "user/audio.mp3" }),
      reuseExternalId: "rel-1",
    });

    expect(state.provider.deleteTrack).toHaveBeenCalledWith("rel-1", "stale-track");
    expect(state.provider.deleteTrack).not.toHaveBeenCalledWith("rel-1", "keep-track");
  });

  it("adopts a release that already reached the pipeline instead of duplicating it", async () => {
    state.provider.getRelease.mockResolvedValue({
      status: "submitted",
      hasArtwork: true,
      tracks: [{ id: "t1", position: 1, title: "Test Single", hasAudio: true }],
    });

    const result = await submitDropForDistribution({
      drop,
      tracks: [track],
      rightsHolderName: "Ada Obi Holdings Ltd",
      artworkBytes: async () => ({ stream: bytes(), path: "https://cdn.test/art.png" }),
      audioBytesFor: async () => ({ stream: bytes(), path: "user/audio.mp3" }),
      reuseExternalId: "rel-1",
    });

    expect(result).toEqual({ externalId: "rel-1", streetDate: expect.any(String), adoptedStatus: "submitted" });
    expect(state.provider.createRelease).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(state.provider.submit).not.toHaveBeenCalled();
  });

  it("creates a fresh release when the previous one no longer exists", async () => {
    state.provider.getRelease.mockResolvedValue(null);

    await submitDropForDistribution({
      drop,
      tracks: [track],
      rightsHolderName: "Ada Obi Holdings Ltd",
      artworkBytes: async () => ({ stream: bytes(), path: "https://cdn.test/art.png" }),
      audioBytesFor: async () => ({ stream: bytes(), path: "user/audio.mp3" }),
      reuseExternalId: "gone",
    });

    expect(state.provider.createRelease).toHaveBeenCalledTimes(1);
    expect(state.provider.submit).toHaveBeenCalledWith("rel-1");
  });
});
