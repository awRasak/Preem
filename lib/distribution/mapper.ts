import type { ReleaseInput } from "./provider";
import { GENRES } from "@/lib/genres";

export type DropForDistribution = {
  id: string;
  title: string;
  release_type: "single" | "ep" | "album";
  genre: string | null;
  window_end: string | null;
  artwork_path: string | null;
  artist: { stage_name: string };
  previously_released?: boolean;
  original_release_date?: string | null;
};

export type TrackForDistribution = {
  id: string;
  title: string;
  track_number: number;
  audio_file_path: string | null;
  collaborators: string | null;
  lyrics: string | null;
  lyrics_lrc: string | null;
  genre?: string | null;
  language?: string | null;
  composer?: string | null;
  songwriter?: string | null;
  producer?: string | null;
  lyricist?: string | null;
  publisher?: string | null;
  isrc?: string | null;
};

// Preem genres are already display strings via genreLabel(); providers take
// free-text primary genres, so pass through with an "Other" fallback.
export function mapGenre(genre: string | null): string {
  if (!genre || genre === "other") return "Afrobeats";
  // Send the same display names the artist sees in Preem (e.g. "R&B", "Alté"),
  // which is also how Tunearo lists them.
  return GENRES.find((g) => g.value === genre)?.label ?? "Afrobeats";
}

function mapReleaseType(releaseType: string): ReleaseInput["releaseType"] {
  if (releaseType === "ep") return "EP";
  if (releaseType === "album") return "Album";
  return "Single";
}

// Street date: explicit override wins, else the window end (the DSP street
// date IS the countdown end -- pre-submit during the countdown, go live as
// the Preem window closes). Falls back to today for already-closed windows.
export function streetDateFor(
  windowEnd: string | null,
  override: string | null,
): string {
  if (override) return override;
  if (windowEnd) {
    const d = new Date(windowEnd);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function mapTrackToRelease(
  track: TrackForDistribution,
  artistName: string,
): ReleaseInput["tracks"][number] {
  return {
    title: track.title,
    trackNumber: track.track_number,
    artistName,
    ...(track.collaborators ? { featuredNames: track.collaborators } : {}),
    ...(track.lyrics_lrc || track.lyrics
      ? { lyrics: track.lyrics_lrc ?? track.lyrics ?? undefined }
      : {}),
    ...(track.genre ? { genre: track.genre } : {}),
    ...(track.language ? { language: track.language } : {}),
    ...(track.composer ? { composer: track.composer } : {}),
    ...(track.songwriter ? { songwriter: track.songwriter } : {}),
    ...(track.producer ? { producer: track.producer } : {}),
    ...(track.lyricist ? { lyricist: track.lyricist } : {}),
    ...(track.publisher ? { publisher: track.publisher } : {}),
    ...(track.isrc ? { isrc: track.isrc } : {}),
  };
}

export function mapDropToRelease(
  drop: DropForDistribution,
  tracks: TrackForDistribution[],
  streetDate: string,
  rightsHolderName: string | null = null,
): ReleaseInput {
  return {
    title: drop.title,
    artistName: drop.artist.stage_name,
    releaseType: mapReleaseType(drop.release_type),
    genre: mapGenre(drop.genre),
    releaseDate: streetDate,
    labelName: "Preem",
    copyrightYear: new Date(streetDate).getFullYear(),
    // Blank settings rows must still produce a valid C/P line; QC rejected
    // earlier releases whose copyright_holder was null.
    rightsHolderName: rightsHolderName?.trim() ?? "",
    ...(drop.previously_released
      ? {
          previouslyReleased: true,
          originalReleaseDate: drop.original_release_date ?? null,
        }
      : {}),
    tracks: tracks.map((t) => mapTrackToRelease(t, drop.artist.stage_name)),
  };
}

// Lead-time guard: Boomplay-class stores want ~2 weeks. Warn (don't block)
// when the street date is closer than this.
export const LEAD_TIME_WARN_DAYS = 14;

export function leadTimeDays(streetDate: string): number {
  const ms = new Date(`${streetDate}T00:00:00`).getTime() - Date.now();
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}
