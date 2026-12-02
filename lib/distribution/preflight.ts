import type { SupabaseClient } from "@supabase/supabase-js";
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
  | "audio_missing"
  | "audio_not_found";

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
}: {
  drop: DropForDistribution;
  tracks: TrackForDistribution[];
  streetDate: string;
}): DistributionIssue[] {
  const issues: DistributionIssue[] = [];

  if (!drop.title?.trim()) {
    issues.push({
      code: "release_title",
      message: "Add a release title before distributing.",
    });
  }
  if (!drop.artist?.stage_name?.trim()) {
    issues.push({
      code: "artist_name",
      message: "Add the artist's stage name before distributing.",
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
    const label = track.title?.trim() ? `"${track.title.trim()}"` : "a track";
    if (!track.title?.trim()) {
      issues.push({
        code: "track_title",
        message: "Every track needs a title before distributing.",
        trackId: track.id,
      });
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
    if (!track.audio_file_path?.trim()) {
      issues.push({
        code: "audio_missing",
        message: `Add an audio file for ${label} before distributing.`,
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
        fetch(artworkUrl, {
          method: "HEAD",
          signal: AbortSignal.timeout(ASSET_TIMEOUT_MS),
        }),
        "Cover artwork check",
      );
      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || (contentType && !contentType.startsWith("image/"))) {
        issues.push({
          code: "artwork_unreachable",
          message:
            "Cover artwork couldn't be loaded. Re-upload the image, then try again.",
        });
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
}: {
  admin: SupabaseClient;
  drop: DropForDistribution;
  tracks: TrackForDistribution[];
  streetDate: string;
}): Promise<DistributionPreflight> {
  const issues = [
    ...distributionMetadataIssues({ drop, tracks, streetDate }),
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
