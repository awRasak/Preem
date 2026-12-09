import sharp from "sharp";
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

let validPng: Buffer | null = null;
async function getValidPng(width = 1500, height = 1500) {
  if (width === 1500 && height === 1500 && validPng) return validPng;
  const buf = await sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 20, b: 20 } },
  })
    .png()
    .toBuffer();
  if (width === 1500 && height === 1500) validPng = buf;
  return buf;
}

function artworkResponse({
  ok = true,
  contentType = "image/png",
  body = null as Buffer | null,
}: { ok?: boolean; contentType?: string; body?: Buffer | null } = {}) {
  return {
    ok,
    status: ok ? 200 : 404,
    headers: new Headers(contentType ? { "content-type": contentType } : {}),
    arrayBuffer: async () => (body ?? Buffer.alloc(0)).buffer.slice(body?.byteOffset ?? 0, (body?.byteOffset ?? 0) + (body?.byteLength ?? 0)),
  };
}

describe("distributionMetadataIssues", () => {
  it("accepts a complete release", () => {
    expect(
      distributionMetadataIssues({ drop, tracks: [track], streetDate: "2026-12-01", rightsHolderName: "Ada Obi Holdings Ltd"}),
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
      rightsHolderName: "Ada Obi Holdings Ltd",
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
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(issues.map((issue) => issue.code)).toContain("no_tracks");
  });

  it("rejects links, handles, and featured-artist text in titles", () => {
    const issues = distributionMetadataIssues({
      drop: {
        ...drop,
        title: "My Song https://x.com/me",
        artist: { stage_name: "@badhandle" },
      },
      tracks: [{ ...track, title: "My Song feat. Someone" }],
      streetDate: "2026-12-01",
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(issues.filter((i) => i.code === "metadata_text")).toHaveLength(3);
  });

  it("rejects unsupported audio formats", () => {
    const issues = distributionMetadataIssues({
      drop,
      tracks: [{ ...track, audio_file_path: "user/track.ogg" }],
      streetDate: "2026-12-01",
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(issues.map((i) => i.code)).toContain("audio_format");
  });
});

describe("distributionAssetIssues", () => {
  it("passes when the cover loads and every audio object exists", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse({ body: await getValidPng() })));
    await expect(
      distributionAssetIssues({ admin: adminWithAudio(), artworkUrl: drop.artwork_path, tracks: [track] }),
    ).resolves.toEqual([]);
  });

  it("rejects an unreachable cover", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse({ ok: false, contentType: "text/html" })));
    const issues = await distributionAssetIssues({
      admin: adminWithAudio(),
      artworkUrl: drop.artwork_path,
      tracks: [track],
    });
    expect(issues.map((issue) => issue.code)).toEqual(["artwork_unreachable"]);
  });

  it("rejects a cover URL that is not an image", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse({ ok: true, contentType: "text/html" })));
    const issues = await distributionAssetIssues({
      admin: adminWithAudio(),
      artworkUrl: drop.artwork_path,
      tracks: [track],
    });
    expect(issues.map((issue) => issue.code)).toEqual(["artwork_unreachable"]);
  });

  it("rejects audio paths whose storage object is gone", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse({ body: await getValidPng() })));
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
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse({ body: await getValidPng() })));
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
    vi.stubGlobal("fetch", vi.fn(async () => artworkResponse({ ok: false })));
    const result = await preflightDistribution({
      admin: adminWithAudio(["user/audio.wav"]),
      drop: { ...drop, artwork_path: null },
      tracks: [{ ...track, title: " " }],
      streetDate: "2026-12-01",
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["artwork_missing", "track_title", "audio_not_found"]),
    );
    expect(result.error).toMatch(/Also:/);
  });

  it("rejects artwork that is too small or not square", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => artworkResponse({ body: await getValidPng(1000, 1200) })),
    );
    const result = await preflightDistribution({
      admin: adminWithAudio(),
      drop,
      tracks: [track],
      streetDate: "2026-12-01",
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["artwork_too_small", "artwork_not_square"]),
    );
  });

  it("rejects invalid artwork bytes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => artworkResponse({ body: Buffer.from("not-an-image") })),
    );
    const result = await preflightDistribution({
      admin: adminWithAudio(),
      drop,
      tracks: [track],
      streetDate: "2026-12-01",
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(result.issues.map((issue) => issue.code)).toContain("artwork_invalid");
  });
});

describe("distributionMetadataIssues: rejected-release rules", () => {
  const base = { drop, tracks: [track], streetDate: "2026-12-01" };

  it("blocks a single-word rights holder (the Preem fallback)", () => {
    const codes = distributionMetadataIssues({ ...base, rightsHolderName: "Preem" }).map((i) => i.code);
    expect(codes).toContain("rights_holder");
  });

  it("blocks a missing rights holder", () => {
    const codes = distributionMetadataIssues({ ...base, rightsHolderName: null }).map((i) => i.code);
    expect(codes).toContain("rights_holder");
  });

  it("accepts a full legal name", () => {
    const codes = distributionMetadataIssues({ ...base, rightsHolderName: "Ada Obi Holdings Ltd" }).map((i) => i.code);
    expect(codes).not.toContain("rights_holder");
  });

  it("blocks brackets and version tags in release and track titles", () => {
    const issues = distributionMetadataIssues({
      drop: { ...drop, title: "Calm down (Remix)" },
      tracks: [{ ...track, title: "Calm down [Live]" }],
      streetDate: "2026-12-01",
      rightsHolderName: "Ada Obi Holdings Ltd",
    });
    expect(issues.filter((i) => i.code === "title_brackets")).toHaveLength(2);
  });
});
