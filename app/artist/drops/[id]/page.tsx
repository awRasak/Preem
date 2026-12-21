import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Nav, NavLink } from "@/components/Nav";
import { DistributionGuidance } from "@/components/DistributionGuidance";
import { formatNaira, isDropLive } from "@/lib/format";
import { distributionEligibility } from "@/lib/distribution/unlock";
import { loadDistributionChecklist } from "@/lib/distribution/checklist";
import { DropHeaderEditable } from "./DropHeaderEditable";
import { PreSavePanel } from "./PreSavePanel";
import { TrackSplitManager } from "./TrackSplitManager";
import { DistributionPanel } from "./DistributionPanel";
import { DropLifecycle } from "./DropLifecycle";
import type { Drop, DropTrack, TrackChangeRequest } from "@/lib/types";

export default async function ArtistDropDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/artist/login");

  const { data: drop } = await supabase
    .from("drops")
    .select("*, artist:artists!drops_artist_id_fkey(stage_name, rights_holder_name)")
    .eq("id", id)
    .eq("artist_id", user.id)
    .single();

  if (!drop) notFound();

  const artistName = Array.isArray(drop.artist)
    ? drop.artist[0]?.stage_name
    : drop.artist?.stage_name;

  const { data: tracksData } = await supabase
    .from("drop_tracks")
    .select("*")
    .eq("drop_id", id)
    .order("track_number", { ascending: true });
  const tracks = (tracksData ?? []) as DropTrack[];

  // Pending audio-change requests for this release's tracks, so each track
  // can show its review state instead of offering a duplicate form.
  const { data: changeRequestsData } = await supabase
    .from("track_change_requests")
    .select("*")
    .eq("drop_id", id)
    .eq("status", "pending");

  const { data: buyers } = await supabase
    .from("purchases")
    .select("fan_name, fan_phone, amount_kobo, purchased_at, track_id")
    .eq("drop_id", id)
    .eq("status", "success")
    .order("purchased_at", { ascending: false });

  const live = isDropLive(drop.window_end);
  const isBundle = drop.release_type !== "single" && tracks.length > 1;
  const trackTitleById = new Map(tracks.map((t) => [t.id, t.title]));

  const { data: distJob } = await supabase
    .from("distribution_jobs")
    .select("id, status, external_id, street_date, upc, rejection_reason, last_error, submitted_at, live_at")
    .eq("drop_id", id)
    .maybeSingle();

  // Paid-or-sold eligibility for the distribute gate (admin client: reads
  // purchases/unlocks the artist's own session may not be policy'd for).
  const eligibility = await distributionEligibility({
    admin: createAdminClient(),
    dropId: id,
    trackCount: Math.max(tracks.filter((t) => t.audio_file_path).length, 1),
  });

  // Pre-save counts (drafts only) come from the admin client -- drop_presaves
  // is RLS-locked and only server routes may read it.
  let presaveCount = 0;
  if (drop.status === "draft") {
    const admin = createAdminClient();
    const { count } = await admin
      .from("drop_presaves")
      .select("id", { count: "exact", head: true })
      .eq("drop_id", id);
    presaveCount = count ?? 0;
  }

  return (
    <>
      <Nav role="artist">
        <NavLink href="/artist/drops">← Drops</NavLink>
      </Nav>
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-8 sm:px-8">
        <DropHeaderEditable
          drop={drop as Drop}
          tracks={tracks}
          artistName={artistName ?? ""}
          hasSales={(buyers?.length ?? 0) > 0}
          pendingRequests={(changeRequestsData ?? []) as TrackChangeRequest[]}
        />

        <DropLifecycle
          dropId={drop.id}
          dropTitle={drop.title as string}
          status={drop.status as string}
          hasSales={(buyers?.length ?? 0) > 0}
          isExclusive={Boolean(drop.is_exclusive)}
        />

        {!live && <DistributionGuidance dropId={drop.id} />}

        <DistributionPanel
          checklist={
            !distJob || ["not_submitted", "failed", "rejected"].includes(distJob.status)
              ? await loadDistributionChecklist({ admin: createAdminClient(), dropId: drop.id })
              : null
          }
          dropId={drop.id}
          dropTitle={drop.title as string}
          initialRightsHolderName={
            (Array.isArray(drop.artist) ? drop.artist[0]?.rights_holder_name : drop.artist?.rights_holder_name) ?? null
          }
          previouslyReleased={Boolean((drop as { previously_released?: boolean }).previously_released)}
          originalReleaseDate={(drop as { original_release_date?: string | null }).original_release_date ?? null}
          windowEnd={drop.window_end}
          isExclusive={Boolean(drop.is_exclusive)}
          initialEligibility={eligibility}
          initialJob={
            distJob
              ? {
                  id: distJob.id,
                  status: distJob.status,
                  external_id: distJob.external_id,
                  street_date: distJob.street_date,
                  upc: distJob.upc,
                  rejection_reason: distJob.rejection_reason,
                  last_error: distJob.last_error,
                  submitted_at: distJob.submitted_at,
                  live_at: distJob.live_at,
                }
              : null
          }
        />

        {drop.status === "draft" && (
          <PreSavePanel
            dropId={drop.id}
            presaveEnabled={Boolean(drop.presave_enabled)}
            presaveCount={presaveCount}
            releaseDate={drop.window_end}
          />
        )}

        <h2 className="mb-3 text-lg font-bold">Revenue splits</h2>
        <p className="mb-3 text-xs text-muted">
          Who gets paid when each track sells. Empty means 100% you. Changes
          apply to not-yet-paid-out sales only.
        </p>
        <div className="mb-8 space-y-3">
          {tracks.map((t) => (
            <TrackSplitManager
              key={t.id}
              trackId={t.id}
              trackTitle={isBundle ? t.title : (drop.title as string)}
              owner={{ id: user.id, stageName: artistName ?? "You" }}
            />
          ))}
        </div>

        <h2 className="mb-3 text-lg font-bold">Buyers ({buyers?.length ?? 0})</h2>
        <div className="divide-y divide-line rounded-xl border border-line">
          {(buyers ?? []).length === 0 && (
            <p className="p-5 text-sm text-muted">No sales yet.</p>
          )}
          {buyers?.map((b, i) => (
            <div key={i} className="flex items-center justify-between p-4 text-sm">
              <div>
                <div className="font-medium">{b.fan_name}</div>
                <div className="text-xs text-muted">
                  {b.fan_phone}
                  {isBundle && (
                    <>
                      {" · "}
                      {b.track_id ? (trackTitleById.get(b.track_id) ?? "Deleted track") : "Full release"}
                    </>
                  )}
                </div>
              </div>
              <span className="font-mono text-accent">
                {formatNaira(b.amount_kobo)}
              </span>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
