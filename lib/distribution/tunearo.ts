import type {
  AssetUpload,
  DistributionProvider,
  ProviderReleaseSnapshot,
  ReleaseHandle,
  ReleaseInput,
  RoyaltySnapshot,
} from "./provider";

// Tunearo public API (https://api.tunearo.com, base dashboard.tunearo.com).
// REST + JSON, bearer token from TUNEARO_API_KEY (server-only). Signed
// upload URLs for artwork/audio, submit-for-review flow, status polling,
// signed webhooks for release.live and friends.
const BASE = "https://dashboard.tunearo.com/api/public/v1";
const FETCH_TIMEOUT_MS = 30000;

function authHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${process.env.TUNEARO_API_KEY ?? ""}`,
    "Content-Type": "application/json",
  };
}

async function tunearoFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { ...authHeaders(), ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(
      new Error(
        (body && (body.message ?? body.error)) ?? `Tunearo request failed: ${res.status}`,
      ),
      { status: res.status },
    );
  }
  return body as T;
}

function mapReleaseStatus(raw: string): "draft" | "submitted" | "approved" | "rejected" | "live" {
  const value = raw.toLowerCase();
  if (value === "live" || value === "approved" || value === "rejected") return value;
  if (value === "pending") return "submitted";
  return "draft";
}

function releasePayload(input: ReleaseInput) {
  return {
    title: input.title,
    primary_artist_name: input.artistName,
    release_type: input.releaseType,
    primary_genre: input.genre,
    release_date: input.releaseDate,
    label_name: input.labelName,
    copyright_year: input.copyrightYear,
    // C Line (©) / P Line (℗): full registered legal name of the rights holder.
    copyright_holder: input.rightsHolderName,
    producer_copyright_holder: input.rightsHolderName,
    producer_copyright_year: input.copyrightYear,
    licensed_territories_include: "WORLD",
    ...(input.previouslyReleased ? { previously_released: true } : {}),
    ...(input.originalReleaseDate ? { original_release_date: input.originalReleaseDate } : {}),
  };
}

function trackPayload(track: ReleaseInput["tracks"][number]) {
  return {
    title: track.title,
    track_number: track.trackNumber,
    ...(track.artistName ? { primary_artist_name: track.artistName } : {}),
    ...(track.featuredNames ? { featured_artist_names: track.featuredNames } : {}),
    ...(track.lyrics ? { lyrics: track.lyrics } : {}),
    ...(track.genre ? { primary_genre: track.genre } : {}),
    ...(track.language ? { language: track.language } : {}),
    ...(track.composer ? { composer: track.composer } : {}),
    ...(track.songwriter ? { songwriter: track.songwriter } : {}),
    ...(track.producer ? { producer: track.producer } : {}),
    ...(track.lyricist ? { lyricist: track.lyricist } : {}),
    ...(track.publisher ? { publisher: track.publisher } : {}),
    ...(track.isrc ? { isrc: track.isrc } : {}),
  };
}

type TunearoStatusResponse = {
  id: string;
  status: string;
  rejection_reason?: string;
  upc?: string;
  tracks?: { id: string; isrc?: string }[];
};

function toHandle(id: string, body: TunearoStatusResponse): ReleaseHandle {
  const status = mapReleaseStatus(body.status ?? "");
  return {
    externalId: id,
    status,
    rejectionReason: body.rejection_reason,
    upc: body.upc,
    tracks: Array.isArray(body.tracks)
      ? body.tracks
          .filter((t) => t && typeof t.id === "string")
          .map((t) => ({ id: t.id, ...(t.isrc ? { isrc: t.isrc } : {}) }))
      : undefined,
  };
}

type TunearoRoyaltyResponse = {
  currency?: string;
  // Money fields are decimal major units (GBP), not pence. When a period
  // filter is applied the API scopes these aggregates to that range; with no
  // data available to confirm the exact field, prefer lifetime_earnings and
  // fall back to this_month_earnings.
  lifetime_earnings?: number | string;
  this_month_earnings?: number | string;
  transaction_count?: number;
  by_source?: {
    source?: string;
    name?: string;
    store?: string;
    platform?: string;
    amount?: number | string;
    earnings?: number | string;
    total?: number | string;
  }[];
};

function moneyToMinor(value: unknown): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function toRoyaltySnapshot(
  period: string,
  body: TunearoRoyaltyResponse,
): RoyaltySnapshot {
  const gross = Math.max(
    0,
    body.lifetime_earnings !== undefined && body.lifetime_earnings !== null
      ? moneyToMinor(body.lifetime_earnings)
      : moneyToMinor(body.this_month_earnings),
  );
  return {
    period,
    currency: (body.currency ?? "GBP").toUpperCase(),
    grossMinor: gross,
    transactionCount: Number.isFinite(Number(body.transaction_count))
      ? Number(body.transaction_count)
      : 0,
    bySource: (body.by_source ?? []).map((s) => ({
      source: s.source ?? s.name ?? s.store ?? s.platform ?? "unknown",
      amountMinor: moneyToMinor(s.amount ?? s.earnings ?? s.total),
    })),
  };
}

export const tunearoProvider: DistributionProvider = {
  name: "tunearo",

  async createRelease(input: ReleaseInput) {
    // API responds { release: { id } } (the id is nested under "release").
    const body = await tunearoFetch<{ release?: { id: string }; id?: string }>("/releases", {
      method: "POST",
      body: JSON.stringify(releasePayload(input)),
    });
    const externalId = body.release?.id ?? body.id;
    if (!externalId) throw new Error("Tunearo createRelease: no id returned");
    return { externalId };
  },

  // Full release view: status, cover presence, and tracks with their positions
  // and audio state. Used to resume a failed/rejected submission in place.
  async getRelease(externalId: string): Promise<ProviderReleaseSnapshot | null> {
    let body: {
      release?: { status?: string; cover_artwork_url?: string | null };
      tracks?: {
        id?: string;
        position?: number;
        track_number?: number;
        title?: string;
        audio_file_url?: string | null;
      }[];
    };
    try {
      body = await tunearoFetch(`/releases/${encodeURIComponent(externalId)}`);
    } catch (err) {
      if ((err as { status?: number }).status === 404) return null;
      throw err;
    }
    return {
      status: mapReleaseStatus(body.release?.status ?? ""),
      hasArtwork: Boolean(body.release?.cover_artwork_url),
      tracks: (body.tracks ?? [])
        .filter((t) => typeof t.id === "string")
        .map((t) => ({
          id: t.id as string,
          position: Number(t.position ?? t.track_number ?? 0),
          title: t.title ?? "",
          hasAudio: Boolean(t.audio_file_url),
        }))
        .filter((t) => Number.isFinite(t.position) && t.position > 0),
    };
  },

  async updateRelease(externalId: string, input: ReleaseInput): Promise<void> {
    await tunearoFetch(`/releases/${encodeURIComponent(externalId)}`, {
      method: "PATCH",
      body: JSON.stringify(releasePayload(input)),
    });
  },

  async artworkUploadUrl(externalId: string): Promise<AssetUpload> {
    const body = await tunearoFetch<{ upload_url: string; path: string }>(
      `/releases/${encodeURIComponent(externalId)}/artwork-upload-url`,
      { method: "POST" },
    );
    return { uploadUrl: body.upload_url, path: body.path };
  },

  // The signed PUT only writes the object to Tunearo's storage bucket. The
  // release record needs its cover_artwork_url set explicitly or QC rejects
  // it as "Artwork is missing" (confirmed against the live API).
  async attachArtwork(externalId: string, path: string): Promise<void> {
    await tunearoFetch(`/releases/${encodeURIComponent(externalId)}`, {
      method: "PATCH",
      body: JSON.stringify({ cover_artwork_url: path }),
    });
  },

  async addTrack(externalId: string, track: ReleaseInput["tracks"][number]) {
    // API responds { track: { id, isrc } } (nested under "track").
    const body = await tunearoFetch<{ track?: { id: string; isrc?: string }; id?: string; isrc?: string }>(
      `/releases/${encodeURIComponent(externalId)}/tracks`,
      {
        method: "POST",
        body: JSON.stringify(trackPayload(track)),
      },
    );
    const t = body.track ?? body;
    if (!t?.id) throw new Error("Tunearo addTrack: no id returned");
    return { trackId: t.id, ...(t.isrc ? { isrc: t.isrc } : {}) };
  },

  // Only valid while the release is draft/rejected, which is exactly when a
  // retry reuses it.
  async updateTrack(
    externalId: string,
    trackId: string,
    track: ReleaseInput["tracks"][number],
  ): Promise<void> {
    await tunearoFetch(
      `/releases/${encodeURIComponent(externalId)}/tracks/${encodeURIComponent(trackId)}`,
      { method: "PATCH", body: JSON.stringify(trackPayload(track)) },
    );
  },

  async deleteTrack(externalId: string, trackId: string): Promise<void> {
    await tunearoFetch(
      `/releases/${encodeURIComponent(externalId)}/tracks/${encodeURIComponent(trackId)}`,
      { method: "DELETE" },
    );
  },

  async audioUploadUrl(externalId: string, trackId: string): Promise<AssetUpload> {
    const body = await tunearoFetch<{ upload_url: string; path: string }>(
      `/releases/${encodeURIComponent(externalId)}/tracks/${encodeURIComponent(trackId)}/audio-upload-url`,
      { method: "POST" },
    );
    return { uploadUrl: body.upload_url, path: body.path };
  },

  // Tunearo's own upload response advertises this as `next_step`: after the
  // signed PUT, POST the object key to /audio-complete so the track's
  // audio_file_url is set. Skipping it makes QC report "Audio missing".
  async attachAudio(externalId: string, trackId: string, path: string): Promise<void> {
    await tunearoFetch(
      `/releases/${encodeURIComponent(externalId)}/tracks/${encodeURIComponent(trackId)}/audio-complete`,
      { method: "POST", body: JSON.stringify({ path }) },
    );
  },

  async submit(externalId: string): Promise<void> {
    await tunearoFetch(`/releases/${encodeURIComponent(externalId)}/submit`, {
      method: "POST",
    });
  },

  async status(externalId: string): Promise<ReleaseHandle> {
    const body = await tunearoFetch<TunearoStatusResponse>(
      `/releases/${encodeURIComponent(externalId)}/status`,
    );
    return toHandle(externalId, body);
  },

  // GET /royalties?release_id=…&period=YYYY-MM. The public API exposes no
  // per-track or per-transaction breakdown, so the release total is what we
  // allocate (equally across tracks, then by each track's split sheet).
  async royalties(externalId: string, period: string): Promise<RoyaltySnapshot> {
    const body = await tunearoFetch<TunearoRoyaltyResponse>(
      `/royalties?release_id=${encodeURIComponent(externalId)}&period=${encodeURIComponent(period)}`,
    );
    return toRoyaltySnapshot(period, body);
  },
};

export function getProvider(): DistributionProvider | null {
  if (!process.env.TUNEARO_API_KEY) return null;
  return tunearoProvider;
}
