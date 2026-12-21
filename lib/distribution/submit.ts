import type { SupabaseClient } from "@supabase/supabase-js";
import { getProvider } from "./tunearo";
import {
  LEAD_TIME_WARN_DAYS,
  leadTimeDays,
  mapDropToRelease,
  mapTrackToRelease,
  streetDateFor,
  type DropForDistribution,
  type TrackForDistribution,
} from "./mapper";
import type { DistributionStatus, ProviderReleaseSnapshot } from "./provider";
import { distributionEligibility, type DistributionEligibility } from "./unlock";
import {
  distributionMetadataIssues,
  preflightDistribution,
  summarizeDistributionIssues,
  type DistributionIssue,
} from "./preflight";
import { getPlatformSettings } from "@/lib/platform-settings";
import {
  recordDistributionSpend,
  reserveDistributionFunds,
} from "./credits";

async function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${ms}ms`)),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function contentTypeFor(path: string, fallback: string): string {
  const ext = path.split("?")[0].split(".").pop()?.toLowerCase();
  if (fallback === "artwork") {
    if (ext === "png") return "image/png";
    if (ext === "webp") return "image/webp";
    return "image/jpeg";
  }
  if (ext === "mp3") return "audio/mpeg";
  // Tunearo's signed audio PUT stalls on application/octet-stream for .m4a.
  if (ext === "m4a" || ext === "mp4") return "audio/mp4";
  if (ext === "aac") return "audio/aac";
  if (ext === "flac") return "audio/flac";
  if (ext === "wav") return "audio/wav";
  return "application/octet-stream";
}

// Full provider flow for one drop: create (or resume) a release, push artwork
// + every track's audio, submit for review with the street date. Streams bytes
// storage -> provider (half-duplex) so large WAVs never sit in memory.
// Throws with the provider's message on any step -- the caller records it.
export async function submitDropForDistribution({
  drop,
  tracks,
  artworkBytes,
  audioBytesFor,
  streetDateOverride = null,
  onTrackAdded,
  onReleaseCreated,
  rightsHolderName,
  reuseExternalId = null,
}: {
  drop: DropForDistribution;
  tracks: TrackForDistribution[];
  // Resolved by the caller (route/cron) from Supabase storage.
  artworkBytes: () => Promise<{ stream: ReadableStream<Uint8Array> | null; path: string } | null>;
  audioBytesFor: (
    track: TrackForDistribution,
  ) => Promise<{ stream: ReadableStream<Uint8Array> | null; path: string } | null>;
  streetDateOverride?: string | null;
  // Called as soon as the provider allocates a track id (and ISRC when it
  // reports one), so identifiers are persisted even if a later upload fails.
  onTrackAdded?: (
    track: TrackForDistribution,
    info: { trackId: string; isrc?: string },
  ) => Promise<void>;
  // Called as soon as the provider creates the release draft. Lets the caller
  // save the external id before uploads, so a mid-flight failure is traceable.
  onReleaseCreated?: (externalId: string) => Promise<void>;
  rightsHolderName: string | null;
  // Set on a retry: the release created by the previous attempt. Drafts and
  // rejected releases are edited in place; a release that already reached the
  // pipeline is adopted instead of duplicated.
  reuseExternalId?: string | null;
}): Promise<{
  externalId: string;
  streetDate: string;
  // Present when the reused release was already submitted/approved/live.
  adoptedStatus?: DistributionStatus;
}> {
  const provider = getProvider();
  if (!provider) {
    throw new Error("Distribution provider is not configured.");
  }
  if (tracks.length === 0) {
    throw new Error("Drop has no tracks to distribute.");
  }

  const streetDate = streetDateFor(drop.window_end, streetDateOverride);

  // Last line of defence at the provider boundary: a release is never created
  // for metadata that Tunearo's QC will reject. submitDropJob also checks the
  // assets exist in storage; this pure check catches direct callers.
  const metadataIssues = distributionMetadataIssues({
    drop,
    tracks,
    streetDate,
    rightsHolderName,
  });
  if (metadataIssues.length > 0) {
    throw new Error(summarizeDistributionIssues(metadataIssues));
  }

  // Resolve the cover bytes before creating the release: a failed download
  // must not leave an empty draft (and its track credits) behind on the
  // provider.
  const art = await artworkBytes();
  if (!art?.stream) {
    throw new Error("Could not read this drop's cover artwork — please retry.");
  }

  const releaseInput = mapDropToRelease(drop, tracks, streetDate, rightsHolderName);

  // Retries reuse the release the previous attempt created. Every new release
  // consumes track credits on the provider, and the abandoned draft lingers,
  // so only create one when there's nothing usable to resume.
  let externalId: string;
  let existing: ProviderReleaseSnapshot | null = null;
  if (reuseExternalId) {
    existing = await provider.getRelease(reuseExternalId);
    if (existing && existing.status !== "draft" && existing.status !== "rejected") {
      return { externalId: reuseExternalId, streetDate, adoptedStatus: existing.status };
    }
    if (existing) {
      await provider.updateRelease(reuseExternalId, releaseInput);
      externalId = reuseExternalId;
    } else {
      externalId = (await provider.createRelease(releaseInput)).externalId;
      if (onReleaseCreated) await onReleaseCreated(externalId);
    }
  } else {
    externalId = (await provider.createRelease(releaseInput)).externalId;
    // Persist the provider id before any upload: if a later step fails, the
    // job still points at the release it created instead of orphaning a draft.
    if (onReleaseCreated) await onReleaseCreated(externalId);
  }

  const { uploadUrl, path } = await provider.artworkUploadUrl(externalId);
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentTypeFor(art.path, "artwork") },
    body: art.stream,
    // @ts-expect-error Node fetch streaming upload
    duplex: "half",
    signal: AbortSignal.timeout(120000),
  });
  if (!put.ok) {
    throw new Error(`Artwork upload failed: ${put.status}`);
  }
  // Bytes in storage aren't enough — the provider must be told which object
  // key is the cover, or QC rejects the release as "Artwork is missing".
  await provider.attachArtwork(externalId, path);

  const payloadFor = (track: TrackForDistribution) =>
    mapTrackToRelease(track, drop.artist.stage_name);

  const uploadAudio = async (track: TrackForDistribution, trackId: string) => {
    const audio = await audioBytesFor(track);
    if (!audio?.stream) {
      throw new Error(`Missing audio for "${track.title}".`);
    }
    const { uploadUrl, path } = await provider.audioUploadUrl(externalId, trackId);
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentTypeFor(audio.path, "audio") },
      body: audio.stream,
      // @ts-expect-error Node fetch streaming upload
      duplex: "half",
      signal: AbortSignal.timeout(300000),
    });
    if (!put.ok) {
      throw new Error(`Audio upload failed for "${track.title}": ${put.status}`);
    }
    // Same as artwork: the signed PUT writes bytes, this call registers them
    // on the track. Without it QC reports "Audio missing".
    await provider.attachAudio(externalId, trackId, path);
  };

  if (existing) {
    const matched = new Set<string>();
    for (const track of tracks) {
      // Match by position first (what we send as track_number), then by title
      // so a reordered/renumbered track keeps its provider id and audio slot.
      const match =
        existing.tracks.find((t) => t.position === track.track_number && !matched.has(t.id)) ??
        existing.tracks.find(
          (t) =>
            !matched.has(t.id) &&
            t.title.trim().toLowerCase() === track.title.trim().toLowerCase(),
        );
      if (match) {
        matched.add(match.id);
        await provider.updateTrack(externalId, match.id, payloadFor(track));
        if (onTrackAdded) await onTrackAdded(track, { trackId: match.id });
        await uploadAudio(track, match.id);
      } else {
        const { trackId, isrc } = await provider.addTrack(externalId, payloadFor(track));
        if (onTrackAdded) {
          await onTrackAdded(track, { trackId, ...(isrc ? { isrc } : {}) });
        }
        await uploadAudio(track, trackId);
      }
    }
    // Drop tracks that were removed or duplicated since the failed attempt.
    for (const stale of existing.tracks) {
      if (!matched.has(stale.id)) await provider.deleteTrack(externalId, stale.id);
    }
  } else {
    for (const track of tracks) {
      const { trackId, isrc } = await provider.addTrack(externalId, payloadFor(track));
      if (onTrackAdded) {
        await onTrackAdded(track, { trackId, ...(isrc ? { isrc } : {}) });
      }
      await uploadAudio(track, trackId);
    }
  }

  await provider.submit(externalId);
  return { externalId, streetDate };
}

export type DistributionJobRow = {
  id: string;
  status: string;
  external_id: string | null;
  street_date: string | null;
  upc: string | null;
};

export type SubmitDropJobResult =
  | { ok: true; job: DistributionJobRow; warning: string | null }
  | {
      ok: false;
      error: string;
      status: number;
      // "locked" = the pay-or-sell eligibility gate (never a real failure --
      // callers surface the meter, and the daily cron counts it separately).
      code?: "locked";
      locked?: DistributionEligibility;
      // Present when the local QC gate rejected the drop before any provider
      // call, so the UI can list every fix instead of one at a time.
      issues?: DistributionIssue[];
    };

// A 'scheduled' row means "submit in flight" -- set before the provider call,
// flipped to 'submitted' after. If the process dies mid-upload the row is
// stranded there, which today permanently blocks both the panel retry and any
// future attempt (the guard below treats 'scheduled' as already handled). Past
// this age it is certainly dead, so allow a retry rather than bricking the
// drop's distribution.
const STALE_SCHEDULED_MS = 30 * 60 * 1000;

// Full job lifecycle for one drop: verify ownership, refuse to double-submit,
// claim the row, run the provider flow, record success or failure. Shared by
// the artist-triggered route and the auto-submit cron so the two can't drift.
// Returns instead of throwing so each caller maps failures its own way.
export async function submitDropJob({
  admin,
  dropId,
  artistId,
  streetDateOverride = null,
  stores = [],
  previouslyReleased = null,
  originalReleaseDate = null,
}: {
  admin: SupabaseClient;
  dropId: string;
  artistId: string;
  streetDateOverride?: string | null;
  stores?: string[];
  previouslyReleased?: boolean | null;
  originalReleaseDate?: string | null;
}): Promise<SubmitDropJobResult> {
  const { data: drop } = await admin
    .from("drops")
    .select(
      "id, title, release_type, genre, window_end, artwork_path, is_exclusive, artist_id, previously_released, original_release_date, artist:artists!drops_artist_id_fkey(stage_name, approval_status, rights_holder_name)",
    )
    .eq("id", dropId)
    .single();
  if (!drop || drop.artist_id !== artistId) {
    return { ok: false, error: "Drop not found", status: 404 };
  }

  // DSP delivery is externally public under Preem's account -- keep it behind
  // the same admin review that gates the public site.
  const artistRow = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
  if (artistRow?.approval_status !== "approved") {
    return {
      ok: false,
      error: "Your artist account must be approved before distributing to streaming services.",
      status: 403,
    };
  }

  const { data: existing } = await admin
    .from("distribution_jobs")
    .select("id, status, external_id, street_date, upc, updated_at")
    .eq("drop_id", dropId)
    .maybeSingle();
  if (
    existing &&
    existing.status !== "not_submitted" &&
    existing.status !== "failed" &&
    existing.status !== "rejected"
  ) {
    const stale =
      existing.status === "scheduled" &&
      Date.now() - new Date(existing.updated_at).getTime() > STALE_SCHEDULED_MS;
    if (!stale) {
      return {
        ok: true,
        job: {
          id: existing.id,
          status: existing.status,
          external_id: existing.external_id,
          street_date: existing.street_date,
          upc: existing.upc,
        },
        warning: null,
      };
    }
  }

  const { data: trackRows } = await admin
    .from("drop_tracks")
    .select("id, title, track_number, audio_file_path, collaborators, lyrics, lyrics_lrc, genre, language, composer, songwriter, producer, lyricist, publisher, isrc")
    .eq("drop_id", dropId)
    .order("track_number", { ascending: true });
  // Keep every track. The previous filter silently dropped tracks whose audio
  // was missing, which both under-reported the release and hid the problem;
  // the QC gate below rejects the whole drop instead.
  const tracks = (trackRows ?? []) as TrackForDistribution[];

  const settings = await getPlatformSettings(admin);
  // Persist re-release metadata if the artist set it from the panel, so
  // the drop row stays the source of truth.
  if (previouslyReleased !== null) {
    await admin
      .from("drops")
      .update({
        previously_released: previouslyReleased,
        original_release_date: originalReleaseDate ?? null,
      })
      .eq("id", dropId);
    drop.previously_released = previouslyReleased;
    drop.original_release_date = originalReleaseDate ?? null;
  }

  const streetDate = streetDateFor(drop.window_end, streetDateOverride);

  // Local QC gate. Tunearo charges per submitted track and does not refund a
  // rejection, so prove the release is complete before claiming a job row,
  // reserving funds or creating a provider draft. The storage check covers
  // paths that are in the database but whose objects are gone.
  const preflight = await preflightDistribution({
    admin,
    drop: {
      id: drop.id,
      title: drop.title,
      release_type: drop.release_type,
      genre: drop.genre,
      window_end: drop.window_end,
      artwork_path: drop.artwork_path,
      artist: { stage_name: artistRow?.stage_name ?? "" },
      previously_released:
        previouslyReleased ?? drop.previously_released ?? false,
      original_release_date:
        originalReleaseDate ?? drop.original_release_date ?? null,
    },
    tracks,
    streetDate,
    rightsHolderName: artistRow?.rights_holder_name ?? null,
  });
  if (!preflight.ok) {
    return {
      ok: false,
      error: preflight.error ?? "This drop isn't ready for distribution.",
      status: 400,
      issues: preflight.issues,
    };
  }

  // Earn-it-or-pay-it gate: the distributor bills per submitted track, so a
  // drop must either have sold enough that Preem's commission covers that
  // cost, or carry a paid one-time unlock. Checked here (not in the route)
  // so the artist button, the wizard's auto-submit and the cron all share
  // one enforcement point -- and before any job row is claimed.
  const eligibility = await distributionEligibility({
    admin,
    dropId,
    trackCount: tracks.length,
  });
  if (!eligibility.unlocked) {
    return {
      ok: false,
      error: `This drop isn't eligible for distribution yet — ${eligibility.hint}`,
      status: 403,
      code: "locked",
      locked: eligibility,
    };
  }

  // Backfill the reserve for drops paid/sold before the ledger existed, and
  // cover sales-qualified drops at the moment they are submitted. The unique
  // reserve:<drop_id> key stops a drop that did both from being counted twice.
  await reserveDistributionFunds({
    admin,
    dropId,
    source: eligibility.by === "paid" ? "paid" : "sales",
    trackCount: tracks.length,
    ngnPerUsd: settings.ngnPerUsd,
  });

  const warning =
    leadTimeDays(streetDate) < LEAD_TIME_WARN_DAYS
      ? `Street date is ${leadTimeDays(streetDate)} day(s) out -- some stores (notably Boomplay) can take ~2 weeks to ingest, so they may go live late.`
      : null;

  const { data: job } = await admin
    .from("distribution_jobs")
    .upsert(
      {
        drop_id: dropId,
        provider: "tunearo",
        status: "scheduled",
        street_date: streetDate,
        stores,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "drop_id" },
    )
    .select("id")
    .single();
  if (!job) {
    return { ok: false, error: "Could not start distribution.", status: 500 };
  }

  try {
    const { externalId, adoptedStatus } = await submitDropForDistribution({
      drop: {
        id: drop.id,
        title: drop.title,
        release_type: drop.release_type,
        genre: drop.genre,
        window_end: drop.window_end,
        artwork_path: drop.artwork_path,
        artist: { stage_name: artistRow?.stage_name ?? "" },
        previously_released:
          previouslyReleased ?? drop.previously_released ?? false,
        original_release_date:
          originalReleaseDate ?? drop.original_release_date ?? null,
      },
      tracks,
      onReleaseCreated: async (externalId) => {
        await admin
          .from("distribution_jobs")
          .update({
            external_id: externalId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", job.id);
      },
      artworkBytes: async () => {
        if (!drop.artwork_path) return null;
        // artwork_path is a public URL (stored at wizard upload time). Bound
        // this fetch too: a stalled origin otherwise leaves the job stranded
        // in "scheduled" until the stale-job guard eventually expires.
        const res = await fetch(drop.artwork_path, {
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok || !res.body) return null;
        // Hand fetch a fresh stream we own, not the Response's own body:
        // passing res.body straight through can leave it locked/disturbed
        // ("Response body object should not be disturbed or locked").
        const bytes = new Uint8Array(await res.arrayBuffer());
        return {
          stream: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(bytes);
              controller.close();
            },
          }),
          path: drop.artwork_path,
        };
      },
      audioBytesFor: async (track) => {
        if (!track.audio_file_path) return null;
        const { data, error } = await withTimeout(
          admin.storage.from("audio").download(track.audio_file_path),
          120_000,
          `Audio download for "${track.title}"`,
        );
        if (error || !data) return null;
        return { stream: data.stream(), path: track.audio_file_path };
      },
      onTrackAdded: async (track, info) => {
        await admin
          .from("drop_tracks")
          .update({
            provider_track_id: info.trackId,
            ...(info.isrc ? { isrc: info.isrc } : {}),
          })
          .eq("id", track.id);
      },
      streetDateOverride,
      rightsHolderName: artistRow?.rights_holder_name ?? null,
      reuseExternalId: existing?.external_id ?? null,
    });

    const adoptedLive = adoptedStatus === "live";
    const { data: updated } = await admin
      .from("distribution_jobs")
      .update({
        external_id: externalId,
        status: adoptedLive ? "live" : "submitted",
        submitted_at: new Date().toISOString(),
        ...(adoptedLive ? { live_at: new Date().toISOString() } : {}),
        last_error: null,
        rejection_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id)
      .select("id, status, external_id, street_date, upc")
      .single();

    await recordDistributionSpend({
      admin,
      dropId,
      jobId: job.id,
      trackCount: tracks.length,
    });

    return { ok: true, job: updated as DistributionJobRow, warning };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Distribution failed";
    await admin
      .from("distribution_jobs")
      .update({ status: "failed", last_error: message, updated_at: new Date().toISOString() })
      .eq("id", job.id);
    return { ok: false, error: message, status: 502 };
  }
}
