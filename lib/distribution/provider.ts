// Distribution provider adapter interface (v1: Tunearo).
// Every provider speaks the same shape to the rest of Preem: create a
// release from a drop, upload assets, submit with a street date, report
// status. Swapping providers later touches only the adapter, never UI.

export type DistributionStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "rejected"
  | "live";

export type ReleaseInput = {
  title: string;
  artistName: string;
  releaseType: "Single" | "EP" | "Album";
  genre: string;
  releaseDate: string; // YYYY-MM-DD, the DSP street date
  labelName: string;
  copyrightYear: number;
  // Full registered legal name for C Line (©) / P Line (℗).
  rightsHolderName: string;
  // Re-release support: Tunearo marks the release as previously released and
  // keeps the original release date on the DSP record.
  previouslyReleased?: boolean;
  originalReleaseDate?: string | null;
  tracks: {
    title: string;
    trackNumber: number;
    // Track-level artist. Tunearo does not reliably inherit the release artist,
    // so send it explicitly or QC can report the track's fields as incomplete.
    artistName?: string;
    featuredNames?: string;
    lyrics?: string;
    genre?: string;
    language?: string;
    composer?: string;
    songwriter?: string;
    producer?: string;
    lyricist?: string;
    publisher?: string;
    isrc?: string;
  }[];
};

export type ReleaseHandle = {
  externalId: string;
  status: DistributionStatus;
  rejectionReason?: string;
  upc?: string;
  // Present when the provider reports track-level identifiers in its status
  // payload (Tunearo assigns ISRCs at submission).
  tracks?: { id: string; isrc?: string }[];
};

export type AssetUpload = {
  uploadUrl: string;
  // Storage object key returned by the provider. Uploading the bytes is only
  // half the job: the provider also needs this path attached to the release /
  // track before it will treat the asset as present.
  path: string;
};

// Provider-side state used to resume a failed/rejected submission without
// creating another release (each release consumes track credits).
export type ProviderReleaseSnapshot = {
  status: DistributionStatus;
  hasArtwork: boolean;
  tracks: {
    id: string;
    position: number;
    title: string;
    hasAudio: boolean;
  }[];
};

// One release's earnings for one reporting month, normalised to the
// provider's minor unit (pence for GBP). The provider is the source of
// truth for its own cut; `grossMinor` is what it reports as payable.
export type RoyaltySnapshot = {
  period: string; // YYYY-MM
  currency: string; // ISO 4217, e.g. "GBP"
  grossMinor: number;
  transactionCount: number;
  bySource: { source: string; amountMinor: number }[];
};

export interface DistributionProvider {
  readonly name: string;
  createRelease(input: ReleaseInput): Promise<{ externalId: string }>;
  // Read the provider-side release so a retry can resume a draft/rejected
  // release instead of creating a fresh one. Returns null when it no longer
  // exists (deleted at the provider).
  getRelease(externalId: string): Promise<ProviderReleaseSnapshot | null>;
  // Re-write metadata on a draft/rejected release before resubmitting.
  updateRelease(externalId: string, input: ReleaseInput): Promise<void>;
  artworkUploadUrl(externalId: string): Promise<AssetUpload>;
  // Attach the uploaded object key to the release (Tunearo QC checks this).
  attachArtwork(externalId: string, path: string): Promise<void>;
  addTrack(
    externalId: string,
    track: ReleaseInput["tracks"][number],
  ): Promise<{ trackId: string; isrc?: string }>;
  // Update an existing track on a draft/rejected release (used on retries).
  updateTrack(
    externalId: string,
    trackId: string,
    track: ReleaseInput["tracks"][number],
  ): Promise<void>;
  // Remove a track that no longer belongs to the drop (draft/rejected only).
  deleteTrack(externalId: string, trackId: string): Promise<void>;
  audioUploadUrl(externalId: string, trackId: string): Promise<AssetUpload>;
  // Attach the uploaded object key to the track (Tunearo QC checks this).
  attachAudio(externalId: string, trackId: string, path: string): Promise<void>;
  submit(externalId: string): Promise<void>;
  status(externalId: string): Promise<ReleaseHandle>;
  // Provider-reported earnings for one release in one month.
  royalties(externalId: string, period: string): Promise<RoyaltySnapshot>;
}
