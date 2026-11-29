import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/Button";
import { SongsTable, type AdminSong } from "../../SongsTable";

export const revalidate = 0;

export default async function AdminSongsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter: rawFilter } = await searchParams;
  const filter = ["all", "streaming", "processing", "failed"].includes(rawFilter ?? "")
    ? rawFilter!
    : "all";

  const supabase = await createClient();

  const [{ data: drops }, { data: successPurchases }, { data: allTracks }, { data: jobs }] = await Promise.all([
    supabase
      .from("drops")
      .select("id, title, artist_id, release_type, status, min_price_kobo, created_at, artists!drops_artist_id_fkey(stage_name)")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("purchases").select("drop_id").eq("status", "success").limit(5000),
    supabase
      .from("drop_tracks")
      .select("id, drop_id, track_number, title")
      .order("track_number", { ascending: true })
      .limit(5000),
    supabase
      .from("distribution_jobs")
      .select("drop_id, status, street_date, submitted_at, live_at, rejection_reason, last_error")
      .limit(5000),
  ]);

  const salesCountByDrop = new Map<string, number>();
  for (const p of successPurchases ?? []) {
    salesCountByDrop.set(p.drop_id, (salesCountByDrop.get(p.drop_id) ?? 0) + 1);
  }

  const tracksByDrop = new Map<string, { id: string; number: number; title: string }[]>();
  for (const t of allTracks ?? []) {
    const list = tracksByDrop.get(t.drop_id) ?? [];
    list.push({ id: t.id, number: t.track_number, title: t.title });
    tracksByDrop.set(t.drop_id, list);
  }

  const jobByDrop = new Map<string, { status: string; streetDate: string | null; submittedAt: string | null; liveAt: string | null; rejectionReason: string | null; lastError: string | null }>();
  for (const j of jobs ?? []) {
    jobByDrop.set(j.drop_id, {
      status: j.status,
      streetDate: j.street_date,
      submittedAt: j.submitted_at,
      liveAt: j.live_at,
      rejectionReason: j.rejection_reason,
      lastError: j.last_error,
    });
  }

  const songs: AdminSong[] = (drops ?? []).map((d) => {
    const artist = d.artists as unknown as
      | { stage_name: string }
      | { stage_name: string }[]
      | null;
    const artistName = Array.isArray(artist) ? artist[0]?.stage_name : artist?.stage_name;
    return {
      id: d.id,
      title: d.title,
      artistId: d.artist_id,
      artistName: artistName ?? "Unknown artist",
      releaseType: d.release_type,
      status: d.status,
      minPriceKobo: d.min_price_kobo,
      salesCount: salesCountByDrop.get(d.id) ?? 0,
      createdAt: d.created_at,
      tracks: tracksByDrop.get(d.id) ?? [],
      distributionStatus: jobByDrop.get(d.id)?.status ?? null,
      distributionStreetDate: jobByDrop.get(d.id)?.streetDate ?? null,
    };
  });


  const filteredSongs =
    filter === "all"
      ? songs
      : filter === "streaming"
        ? songs.filter((s) => s.distributionStatus === "live")
        : filter === "processing"
          ? songs.filter((s) => ["submitted", "scheduled"].includes(s.distributionStatus ?? ""))
          : songs.filter((s) => ["rejected", "failed"].includes(s.distributionStatus ?? ""));

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold">Songs ({songs.length})</h1>
        <Button href="/admin/songs/new" variant="primary" className="!px-4 !py-2 text-xs">
          + New drop
        </Button>
      </div>
      <div className="mb-5 flex gap-2 border-b border-line">
        {[
          { id: "all", label: "All" },
          { id: "streaming", label: "On streaming" },
          { id: "processing", label: "Processing" },
          { id: "failed", label: "Failed / Needs fixes" },
        ].map((t) => (
          <a
            key={t.id}
            href={t.id === "all" ? "/admin/songs" : `/admin/songs?filter=${t.id}`}
            className={`border-b-2 px-3 py-2 text-xs font-bold transition-colors ${
              filter === t.id
                ? "border-accent text-paper"
                : "border-transparent text-muted hover:text-paper"
            }`}
          >
            {t.label}
          </a>
        ))}
      </div>
      <SongsTable songs={filteredSongs} />
    </main>
  );
}
