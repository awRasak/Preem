import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const provider = {
    name: "fake",
    createRelease: vi.fn(async () => ({ externalId: "rel-1" })),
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

function bytes(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.close();
    },
  });
}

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
      drop: {
        id: "drop-1",
        title: "Test Single",
        release_type: "single",
        genre: "afrobeats",
        window_end: null,
        artwork_path: "https://cdn.test/art.png",
        artist: { stage_name: "Test Artist" },
      },
      tracks: [
        {
          id: "t1",
          title: "Test Single",
          track_number: 1,
          audio_file_path: "user/audio.mp3",
          collaborators: null,
          lyrics: null,
          lyrics_lrc: null,
        },
      ],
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
});
