import type { SupabaseClient } from "@supabase/supabase-js";
import {
  distributionAssetIssues,
  distributionMetadataIssues,
  type DistributionIssue,
  type DistributionIssueCode,
} from "./preflight";
import { streetDateFor, type TrackForDistribution } from "./mapper";

// The same rules submitDropJob enforces, grouped into the checklist an artist
// reads before pressing Distribute. Computed on the server so it can't drift
// from the gate: each item is ok only when none of its issue codes fire.
export type ChecklistItem = {
  key: string;
  label: string;
  ok: boolean;
  messages: string[];
};

const GROUPS: { key: string; label: string; codes: DistributionIssueCode[] }[] = [
  { key: "artist", label: "Artist account approved", codes: [] },
  { key: "artist_name", label: "Artist name", codes: ["artist_name"] },
  { key: "rights", label: "Legal name for streaming credits", codes: ["rights_holder"] },
  { key: "title", label: "Release title", codes: ["release_title", "title_brackets", "metadata_text"] },
  { key: "artwork", label: "Cover art (square, 3000×3000px+, JPG/PNG, under 10MB)", codes: ["artwork_missing", "artwork_unreachable", "artwork_invalid", "artwork_too_small", "artwork_not_square", "artwork_too_large"] },
  { key: "release_type", label: "Release type matches track count", codes: ["release_type_track_count"] },
  { key: "tracks", label: "Every track has a title, number and audio", codes: ["no_tracks", "track_title", "track_number", "duplicate_track_number", "audio_missing", "audio_format", "audio_not_found"] },
  { key: "street_date", label: "Release date", codes: ["street_date"] },
];

export function buildChecklist({
  issues,
  artistApproved,
}: {
  issues: DistributionIssue[];
  artistApproved: boolean;
}): { items: ChecklistItem[]; ready: boolean } {
  const items = GROUPS.map((group): ChecklistItem => {
    const messages = issues
      .filter((i) => group.codes.includes(i.code))
      .map((i) => i.message);
    const ok = messages.length === 0 && (group.key !== "artist" || artistApproved);
    if (group.key === "artist" && !artistApproved) {
      messages.push("Your artist account must be approved before distributing to streaming services.");
    }
    return { key: group.key, label: group.label, ok, messages };
  });
  return { items, ready: items.every((i) => i.ok) };
}

export async function loadDistributionChecklist({
  admin,
  dropId,
}: {
  admin: SupabaseClient;
  dropId: string;
}): Promise<{ items: ChecklistItem[]; ready: boolean } | null> {
  const { data: drop } = await admin
    .from("drops")
    .select(
      "id, title, release_type, genre, window_end, artwork_path, artist_id, artist:artists!drops_artist_id_fkey(stage_name, approval_status, rights_holder_name)",
    )
    .eq("id", dropId)
    .maybeSingle();
  if (!drop) return null;

  const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
  const { data: trackRows } = await admin
    .from("drop_tracks")
    .select("id, title, track_number, audio_file_path, collaborators, lyrics, lyrics_lrc, genre, language, composer, songwriter, producer, lyricist, publisher, isrc")
    .eq("drop_id", dropId)
    .order("track_number", { ascending: true });
  // Unfiltered on purpose: a track without audio is flagged here, not silently dropped.
  const tracks = (trackRows ?? []) as TrackForDistribution[];

  const dropForDistribution = {
    id: drop.id,
    title: drop.title,
    release_type: drop.release_type,
    genre: drop.genre,
    window_end: drop.window_end,
    artwork_path: drop.artwork_path,
    artist: { stage_name: artist?.stage_name ?? "" },
  };
  const streetDate = streetDateFor(drop.window_end, null);

  const issues: DistributionIssue[] = [
    ...distributionMetadataIssues({
      drop: dropForDistribution,
      tracks,
      streetDate,
      rightsHolderName: artist?.rights_holder_name ?? null,
    }),
    ...(await distributionAssetIssues({
      admin,
      artworkUrl: drop.artwork_path,
      tracks,
    })),
  ];

  return buildChecklist({
    issues,
    artistApproved: artist?.approval_status === "approved",
  });
}
