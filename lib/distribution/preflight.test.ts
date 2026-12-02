import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  distributionAssetIssues,
  distributionMetadataIssues,
  preflightDistribution,
} from "./preflight";
import type { DropForDistribution, TrackForDistribution } from "./mapper";

const drop: DropForDistribution = {
  id: "drop-1",
  title: "Test Single",
  release_type: "single",
  genre: "afrobeats",
  window_end: null,
  artwork_path: "https://cdn.test/art.png",
  artist: { stage_name: "Test Artist" },
};

const track: TrackForDistribution = {
  id: "t1",
  title: "Test Single",
  track_number: 1,
  audio_file_path: "user/audio.wav",
  collaborators: null,
  lyrics: null,
  lyrics_lrc: null,
};

function adminWithAudio(missing: string[] = [], zeroByte: string[] = []): SupabaseClient {
  return {
    storage: {
      from: () => ({
        info: async (path: string) => {
          if (missing.includes(path)) {
            return { data: null, error: { message: "Object not found" } };
          }
          return {
            data: { size: zeroByte.includes(path) ? 0 : 1024 },
            error: null,
          };
        },
      }),
    },
  } as unknown as SupabaseClient;
}

function artworkResponse(ok = true, contentType = "image/png") {
  return {
    ok,
    status: ok ? 200 : 404,
    headers: new Headers(contentType ? { "content-type": contentType } : {}),
  };
}

describe("distributionMetadataIssues", () => {
  it("accepts a complete release", () => {
    expect(
      distributionMetadataIssues({ drop, tracks: [track], streetDate: "2026-12-01" }),
    ).toEqual([]);
  });

  it("lists every missing field the provider requires", () => {
    const issues = distributionMetadataIssues({
      drop: { ...drop, title: "  ", artwork_path: null, artist: { stage_name: "" } },
      tracks: [
        { ...track, title: " ", audio_file_path: null, track_number: 1 },
        { ...track, id: "t2", title: "Two", track_number: 1 },
        { ...track, id: "t3", title: "Three", track_number: 0 },
      ],
      streetDate: "not-a-date",
    });
    const codes = issues.map((issue) => issue.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "release_title",
        "artist_name",
        "street_date",
        "artwork_missing",
        "track_title",
        "track_number",
        "duplicate_track_number",
        "audio_missing",
      ]),
    );
  });

  it("rejects a drop with no tracks", () => {
    const issues = distributionMetadataIssues({
      drop,
      tracks: [],
      streetDate: "2026-12-01",
    });
    expect(issues.map((issue) => issue.code)).toContain("no_tracks");
  });
});

describe("distributionAssetIssues", () => {
  it("passes when the cover loads and every audio object exists", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse()));
    await expect(
      distributionAssetIssues({ admin: adminWithAudio(), artworkUrl: drop.artwork_path, tracks: [track] }),
    ).resolves.toEqual([]);
  });

  it("rejects an unreachable cover", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse(false, "text/html")));
    const issues = await distributionAssetIssues({
      admin: adminWithAudio(),
      artworkUrl: drop.artwork_path,
      tracks: [track],
    });
    expect(issues.map((issue) => issue.code)).toEqual(["artwork_unreachable"]);
  });

  it("rejects a cover URL that is not an image", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse(true, "text/html")));
    const issues = await distributionAssetIssues({
      admin: adminWithAudio(),
      artworkUrl: drop.artwork_path,
      tracks: [track],
    });
    expect(issues.map((issue) => issue.code)).toEqual(["artwork_unreachable"]);
  });

  it("rejects audio paths whose storage object is gone", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse()));
    const issues = await distributionAssetIssues({
      admin: adminWithAudio(["user/audio.wav"]),
      artworkUrl: drop.artwork_path,
      tracks: [track],
    });
    expect(issues).toEqual([
      expect.objectContaining({ code: "audio_not_found", trackId: "t1" }),
    ]);
  });

  it("rejects a zero-byte audio object left by a failed upload", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse()));
    const issues = await distributionAssetIssues({
      admin: adminWithAudio([], ["user/audio.wav"]),
      artworkUrl: drop.artwork_path,
      tracks: [track],
    });
    expect(issues).toEqual([
      expect.objectContaining({ code: "audio_not_found", trackId: "t1" }),
    ]);
  });
});

describe("preflightDistribution", () => {
  it("combines metadata and asset problems into one actionable error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse(false)));
    const result = await preflightDistribution({
      admin: adminWithAudio(["user/audio.wav"]),
      drop: { ...drop, artwork_path: null },
      tracks: [{ ...track, title: " " }],
      streetDate: "2026-12-01",
    });
    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["artwork_missing", "track_title", "audio_not_found"]),
    );
    expect(result.error).toMatch(/Also:/);
  });
});
