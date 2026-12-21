import type { Genre } from "@/lib/types";

export type ReleaseType = "single" | "ep" | "album";
export type DropType = "early-access" | "exclusive";

// Explicit picker filter for track uploads. A bare "audio/*" lets some
// mobile pickers hide .wav files, so MP3 and WAV are listed by both MIME
// type and extension.
export const AUDIO_ACCEPT =
  "audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/wave,.mp3,.wav";

export type TrackDraft = {
  localId: string;
  file: File | null;
  // Set at autosave time when a file was attached but couldn't be
  // persisted -- lets the resume UI say "re-attach" honestly.
  hadFile: boolean;
  title: string;
  minPriceNaira: string;
  collaborators: string;
  lyrics: string;
  expanded: boolean;
  // Split sheet drafts (plain JSON -- autosave-safe). Saved to
  // track_splits / track_split_invites after the tracks are created.
  splitArtists: { artistId: string; stageName: string; avatarUrl: string | null; shareBps: number }[];
  splitInvites: { name: string; email: string; shareBps: number }[];
};

export type WizardState = {
  artworkFile: File | null;
  artworkPreviewUrl: string | null;
  title: string;
  releaseType: ReleaseType;
  dropType: DropType;
  genre: Genre;
  secondaryGenre: Genre | "";
  description: string;
  singleAudioFile: File | null;
  tracks: TrackDraft[];
  // Singles skip Step 2, so the single's sheet drafts live here instead of
  // on a TrackDraft. Same shapes, same autosave treatment.
  singleSplitArtists: { artistId: string; stageName: string; avatarUrl: string | null; shareBps: number }[];
  singleSplitInvites: { name: string; email: string; shareBps: number }[];
  // EP/album: apply one split to every track (saves re-entering it per track).
  releaseSplitArtists: { artistId: string; stageName: string; avatarUrl: string | null; shareBps: number }[];
  releaseSplitInvites: { name: string; email: string; shareBps: number }[];
  minPriceNaira: string;
  releaseDate: string;
  // Pre-save: open a public "coming soon" page on this draft so fans can
  // leave their number before release. Defaults to ON in the wizard but can
  // be skipped, and can be toggled later from the drop's owner page.
  presaveEnabled: boolean;
  // Distribution: push to streaming via the provider on publish, street
  // date derived from the window end. Retried from the drop page on failure.
  distributeOnRelease: boolean;
  // Re-release support: this drop is a release that was previously
  // distributed elsewhere and is now being re-delivered through Preem.
  previouslyReleased: boolean;
  originalReleaseDate: string;
};

export function defaultReleaseDate(): string {
  const d = new Date(Date.now() + 48 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function newTrackDraft(title = ""): TrackDraft {
  return {
    localId: crypto.randomUUID(),
    file: null,
    hadFile: false,
    title,
    minPriceNaira: "",
    collaborators: "",
    lyrics: "",
    expanded: false,
    splitArtists: [],
    splitInvites: [],
  };
}

export function initialWizardState(): WizardState {
  return {
    artworkFile: null,
    artworkPreviewUrl: null,
    title: "",
    releaseType: "single",
    dropType: "early-access",
    genre: "other",
    secondaryGenre: "",
    description: "",
    singleAudioFile: null,
    tracks: [],
    singleSplitArtists: [],
    singleSplitInvites: [],
    releaseSplitArtists: [],
    releaseSplitInvites: [],
    minPriceNaira: "",
    releaseDate: defaultReleaseDate(),
    presaveEnabled: true,
    distributeOnRelease: false,
    previouslyReleased: false,
    originalReleaseDate: "",
  };
}

// Autosave: the wizard persists to localStorage as the artist types, so a
// refresh, closed tab, or "I'll finish this tonight" never loses the
// session. File objects (audio, artwork) can't survive serialization --
// they're stripped on save and the artist re-attaches them on resume,
// which the UI calls out explicitly.
const DRAFT_VERSION = 1;

export function draftStorageKey(userId: string) {
  return `preem:drop-draft:${userId}`;
}

export type RestoredDraft = {
  step: number;
  state: WizardState;
  savedAt: string;
  hadFiles: boolean;
};

export function isEmptyDraft(state: WizardState): boolean {
  return (
    !state.title.trim() &&
    !state.description.trim() &&
    state.tracks.length === 0 &&
    !state.minPriceNaira.trim() &&
    state.singleAudioFile === null &&
    state.artworkFile === null
  );
}

export function serializeDraft(step: unknown, state: WizardState): string {
  return JSON.stringify({
    v: DRAFT_VERSION,
    savedAt: new Date().toISOString(),
    step: typeof step === "number" ? step : 1,
    singleHadFile: state.singleAudioFile !== null,
    artworkHadFile: state.artworkFile !== null,
    state: {
      ...state,
      artworkFile: null,
      artworkPreviewUrl: null,
      singleAudioFile: null,
      tracks: state.tracks.map((t) => ({ ...t, file: null, hadFile: t.file !== null })),
    },
  });
}

export function parseDraft(raw: string): RestoredDraft | null {
  try {
    const parsed = JSON.parse(raw) as {
      v?: number;
      savedAt?: string;
      step?: number;
      singleHadFile?: boolean;
      artworkHadFile?: boolean;
      state?: WizardState & { tracks?: (TrackDraft & { hadFile?: boolean })[] };
    };
    if (!parsed || parsed.v !== DRAFT_VERSION || !parsed.state) return null;
    const s = parsed.state;
    if (typeof s.title !== "string" || !Array.isArray(s.tracks)) return null;
    const state: WizardState = {
      ...initialWizardState(),
      ...s,
      artworkFile: null,
      artworkPreviewUrl: null,
      singleAudioFile: null,
      singleSplitArtists: Array.isArray(s.singleSplitArtists) ? s.singleSplitArtists : [],
      singleSplitInvites: Array.isArray(s.singleSplitInvites) ? s.singleSplitInvites : [],
      releaseSplitArtists: Array.isArray((s as WizardState).releaseSplitArtists) ? (s as WizardState).releaseSplitArtists : [],
      releaseSplitInvites: Array.isArray((s as WizardState).releaseSplitInvites) ? (s as WizardState).releaseSplitInvites : [],
      tracks: (s.tracks ?? []).map((t) => ({
        ...newTrackDraft(typeof t.title === "string" ? t.title : ""),
        ...t,
        file: null,
      })),
    };
    if (isEmptyDraft(state)) return null;
    const hadFiles = Boolean(
      parsed.singleHadFile ||
        parsed.artworkHadFile ||
        (s.tracks ?? []).some((t) => t.hadFile),
    );
    return {
      step: parsed.step && parsed.step >= 1 && parsed.step <= 4 ? parsed.step : 1,
      state,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
      hadFiles,
    };
  } catch {
    return null;
  }
}
