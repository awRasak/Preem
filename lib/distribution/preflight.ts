import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { DropForDistribution, TrackForDistribution } from "./mapper";

// Pre-submission QC gate. Tunearo bills per submitted track and does not
// refund a rejection, so anything we can prove invalid locally must be
// stopped here -- before createRelease uploads a draft (and spends credits).
// The checks mirror the rejection reasons Tunearo actually returned:
// missing artwork, missing audio, and missing required metadata.
export type DistributionIssueCode =
  | "release_title"
  | "artist_name"
  | "street_date"
  | "no_tracks"
  | "track_title"
  | "track_number"
  | "duplicate_track_number"
  | "artwork_missing"
  | "artwork_unreachable"
  | "artwork_invalid"
  | "artwork_too_small"
  | "artwork_not_square"
  | "audio_missing"
  | "audio_not_found"
  | "audio_format"
  | "metadata_text"
  | "title_brackets"
  | "rights_holder"
  | "release_type_track_count"
  | "artwork_too_large";

export type DistributionIssue = {
  code: DistributionIssueCode;
  message: string;
  trackId?: string;
};

export type DistributionPreflight = {
  ok: boolean;
  issues: DistributionIssue[];
  // Single human-readable line suitable for a toast / API error.
  error: string | null;
};

const STREET_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ASSET_TIMEOUT_MS = 15_000;
// Tunearo's cover-art spec: min 3000x3000 (4096 recommended), max 10MB, JPEG/PNG.
const MIN_ARTWORK_PX = 3000;
const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;
const TRACK_COUNT_BY_RELEASE_TYPE = {
  single: { min: 1, max: 3, label: "Single (1-3 tracks)" },
  ep: { min: 4, max: 6, label: "EP (4-6 tracks)" },
  album: { min: 7, max: Number.POSITIVE_INFINITY, label: "Album (7+ tracks)" },
} as const;
const URL_RE = /(?:https?:\/\/|www\.)\S+/i;
const SOCIAL_HANDLE_RE = /(^|\s)@[A-Za-z0-9._]{2,}/;
const FEAT_IN_TITLE_RE = /\b(feat\.?|ft\.?|featuring)\b/i;
const AUDIO_EXT_RE = /\.(wav|flac|mp3|m4a|aac|aiff|aif|mp4)$/i;
// Tunearo rejects titles with brackets and version tags ("(Remix)", "[Live]").
// Version info belongs in the release metadata, not the title.
const BRACKET_RE = /[()[\]{}]/;

function timeout<T>(work: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ASSET_TIMEOUT_MS);
  });
  return Promise.race([work, guard]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

// Cheap, pure checks: every field the provider requires and every relationship
// between them. Runs on both the API gate and inside the provider flow, so a
// future caller can't skip it by avoiding submitDropJob.
export function distributionMetadataIssues({
  drop,
  tracks,
  streetDate,
  rightsHolderName,
}: {
  drop: DropForDistribution;
  tracks: TrackForDistribution[];
  streetDate: string;
  rightsHolderName: string | null | undefined;
}): DistributionIssue[] {
  const issues: DistributionIssue[] = [];

  // The C/P line must be a registered legal name. A single word (including the
  // "Preem" fallback used when no name is set) is what Tunearo rejected.
  // Re-release: an original release date must be supplied so DSPs keep the
  // original release date on the record.
  if (drop.previously_released && !drop.original_release_date?.trim()) {
    issues.push({
      code: "street_date",
      message: "Enter the original release date for this re-release.",
    });
  }

  const holder = rightsHolderName?.trim() ?? "";
  if (holder.split(/\s+/).filter(Boolean).length < 2) {
    issues.push({
      code: "rights_holder",
      message:
        "Add your full legal name (at least two words) for streaming credits before distributing.",
    });
  }

  const rule = TRACK_COUNT_BY_RELEASE_TYPE[drop.release_type];
  if (rule && (tracks.length < rule.min || tracks.length > rule.max)) {
    issues.push({
      code: "release_type_track_count",
      message: `${tracks.length} track${tracks.length === 1 ? "" : "s"} doesn't match ${rule.label}. Change the release type or the number of tracks.`,
    });
  }

  const releaseTitle = drop.title?.trim() ?? "";
  const artistName = drop.artist?.stage_name?.trim() ?? "";
  if (!releaseTitle) {
    issues.push({
      code: "release_title",
      message: "Add a release title before distributing.",
    });
  } else if (URL_RE.test(releaseTitle) || SOCIAL_HANDLE_RE.test(releaseTitle)) {
    issues.push({
      code: "metadata_text",
      message: "Remove links or social handles from the release title.",
    });
  } else if (BRACKET_RE.test(releaseTitle)) {
    issues.push({
      code: "title_brackets",
      message: `Remove brackets from the release title "${releaseTitle}". Put version details (remix, live, edit) in the description, not the title.`,
    });
  }
  if (!artistName) {
    issues.push({
      code: "artist_name",
      message: "Add the artist's stage name before distributing.",
    });
  } else if (URL_RE.test(artistName) || SOCIAL_HANDLE_RE.test(artistName)) {
    issues.push({
      code: "metadata_text",
      message: "Remove links or social handles from the artist name.",
    });
  }
  if (
    !STREET_DATE_RE.test(streetDate) ||
    Number.isNaN(new Date(`${streetDate}T00:00:00Z`).getTime())
  ) {
    issues.push({
      code: "street_date",
      message: "Choose a valid street date (YYYY-MM-DD) before distributing.",
    });
  }
  if (!drop.artwork_path?.trim()) {
    issues.push({
      code: "artwork_missing",
      message: "Add cover artwork before distributing to streaming services.",
    });
  }
  if (tracks.length === 0) {
    issues.push({
      code: "no_tracks",
      message: "Add at least one track with audio before distributing.",
    });
  }

  const seenNumbers = new Set<number>();
  for (const track of tracks) {
    const trackTitle = track.title?.trim() ?? "";
    const label = trackTitle ? `"${trackTitle}"` : "a track";
    if (!trackTitle) {
      issues.push({
        code: "track_title",
        message: "Every track needs a title before distributing.",
        trackId: track.id,
      });
    } else {
      if (URL_RE.test(trackTitle) || SOCIAL_HANDLE_RE.test(trackTitle)) {
        issues.push({
          code: "metadata_text",
          message: `Remove links or social handles from ${label}.`,
          trackId: track.id,
        });
      }
      if (BRACKET_RE.test(trackTitle)) {
        issues.push({
          code: "title_brackets",
          message: `Remove brackets from ${label}. Put version details (remix, live, edit) in the description, not the title.`,
          trackId: track.id,
        });
      }
      if (FEAT_IN_TITLE_RE.test(trackTitle)) {
        issues.push({
          code: "metadata_text",
          message: `Move featured artists out of ${label} and into the collaborators field.`,
          trackId: track.id,
        });
      }
    }
    if (!Number.isInteger(track.track_number) || track.track_number < 1) {
      issues.push({
        code: "track_number",
        message: `Give ${label} a positive track number.`,
        trackId: track.id,
      });
    } else if (seenNumbers.has(track.track_number)) {
      issues.push({
        code: "duplicate_track_number",
        message: `Two tracks share number ${track.track_number}. Use a unique number for each track.`,
        trackId: track.id,
      });
    } else {
      seenNumbers.add(track.track_number);
    }
    const audioPath = track.audio_file_path?.trim() ?? "";
    if (!audioPath) {
      issues.push({
        code: "audio_missing",
        message: `Add an audio file for ${label} before distributing.`,
        trackId: track.id,
      });
    } else if (!AUDIO_EXT_RE.test(audioPath.split("?")[0])) {
      issues.push({
        code: "audio_format",
        message: `Audio for ${label} must be WAV, FLAC, MP3, M4A, AAC, or AIFF.`,
        trackId: track.id,
      });
    }
  }

  return issues;
}

// Storage checks: the paths can exist in the database while the object itself
// is gone (failed upload, cleanup, bucket migration). Verifying now costs one
// HEAD per asset and prevents a guaranteed rejection after paying for tracks.
export async function distributionAssetIssues({
  admin,
  artworkUrl,
  tracks,
}: {
  admin: SupabaseClient;
  artworkUrl: string | null;
  tracks: TrackForDistribution[];
}): Promise<DistributionIssue[]> {
  const issues: DistributionIssue[] = [];

  if (artworkUrl?.trim()) {
    try {
      const res = await timeout(
        fetch(artworkUrl, { signal: AbortSignal.timeout(ASSET_TIMEOUT_MS) }),
        "Cover artwork check",
      );
      if (!res.ok) {
        issues.push({
          code: "artwork_unreachable",
          message:
            "Cover artwork couldn't be loaded. Re-upload the image, then try again.",
        });
      } else {
        const contentType = res.headers.get("content-type") ?? "";
        if (contentType && !contentType.startsWith("image/")) {
          issues.push({
            code: "artwork_unreachable",
            message:
              "Cover artwork couldn't be loaded. Re-upload the image, then try again.",
          });
        } else {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > MAX_ARTWORK_BYTES) {
            issues.push({
              code: "artwork_too_large",
              message: `Cover artwork must be 10MB or smaller. Current file is ${(buf.length / 1024 / 1024).toFixed(1)}MB.`,
            });
          }
          try {
            const meta = await sharp(buf).metadata();
            const w = meta.width ?? 0;
            const h = meta.height ?? 0;
            const fmt = (meta.format ?? "").toLowerCase();
            if (fmt && !["jpeg", "png"].includes(fmt)) {
              issues.push({
                code: "artwork_invalid",
                message: "Cover artwork must be a JPG or PNG file.",
              });
            }
            if (w < MIN_ARTWORK_PX || h < MIN_ARTWORK_PX) {
              issues.push({
                code: "artwork_too_small",
                message: `Cover artwork must be at least ${MIN_ARTWORK_PX}x${MIN_ARTWORK_PX}px. Current image is ${w}x${h}px.`,
              });
            }
            if (w > 0 && h > 0 && Math.abs(w - h) / Math.max(w, h) > 0.01) {
              issues.push({
                code: "artwork_not_square",
                message: `Cover artwork must be square (1:1). Current image is ${w}x${h}px.`,
              });
            }
          } catch {
            issues.push({
              code: "artwork_invalid",
              message:
                "Cover artwork file is invalid or unsupported. Re-upload a JPG or PNG image.",
            });
          }
        }
      }
    } catch {
      issues.push({
        code: "artwork_unreachable",
        message:
          "Cover artwork couldn't be loaded. Re-upload the image, then try again.",
      });
    }
  }

  const checks = await Promise.all(
    tracks
      .filter((track) => track.audio_file_path?.trim())
      .map(async (track): Promise<DistributionIssue | null> => {
        try {
          const { data, error } = await timeout(
            admin.storage.from("audio").info(track.audio_file_path!.trim()),
            `Audio check for "${track.title}"`,
          );
          // info() is a HEAD; a missing key errors, and a zero-byte object
          // means the upload never completed even though the row exists.
          if (error || !data || (typeof data.size === "number" && data.size <= 0)) {
            return {
              code: "audio_not_found",
              message: `The audio file for "${track.title}" is missing from storage. Re-upload it, then try again.`,
              trackId: track.id,
            };
          }
        } catch {
          return {
            code: "audio_not_found",
            message: `The audio file for "${track.title}" is missing from storage. Re-upload it, then try again.`,
            trackId: track.id,
          };
        }
        return null;
      }),
  );
  for (const issue of checks) {
    if (issue) issues.push(issue);
  }

  return issues;
}

export function summarizeDistributionIssues(issues: DistributionIssue[]): string {
  if (issues.length === 0) return "";
  if (issues.length === 1) return issues[0].message;
  return `${issues[0].message} Also: ${issues
    .slice(1)
    .map((issue) => issue.message)
    .join(" ")}`;
}

export async function preflightDistribution({
  admin,
  drop,
  tracks,
  streetDate,
  rightsHolderName,
}: {
  admin: SupabaseClient;
  drop: DropForDistribution;
  tracks: TrackForDistribution[];
  streetDate: string;
  rightsHolderName: string | null | undefined;
}): Promise<DistributionPreflight> {
  const issues = [
    ...distributionMetadataIssues({ drop, tracks, streetDate, rightsHolderName }),
    ...(await distributionAssetIssues({
      admin,
      artworkUrl: drop.artwork_path,
      tracks,
    })),
  ];
  return {
    ok: issues.length === 0,
    issues,
    error: issues.length === 0 ? null : summarizeDistributionIssues(issues),
  };
}
