import Link from "next/link";
import Image from "next/image";
import { Nav, NavLink } from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { artworkFallback } from "@/lib/placeholder";
import { dropPath } from "@/lib/slug";

export const revalidate = 0;

export default async function WrappedPage() {
  const supabase = await createClient();
  const {
    data: { user: fan },
  } = await supabase.auth.getUser();

  if (!fan) {
    return (
      <>
        <Nav role="fan">
          <NavLink href="/fans">My Music</NavLink>
        </Nav>
        <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
          <h1 className="mb-4 text-2xl font-bold">Your Year in Review</h1>
          <p className="text-sm text-muted">
            Sign in to see your listening stats.
          </p>
        </main>
      </>
    );
  }

  const admin = createAdminClient();
  const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();

  // Total plays and unique tracks.
  const { data: plays } = await admin
    .from("fan_listening_history")
    .select("track_id, played_at, duration_seconds")
    .eq("fan_user_id", fan.id)
    .gte("played_at", yearStart);

  const totalPlays = plays?.length ?? 0;
  const uniqueTracks = new Set(plays?.map((p) => p.track_id)).size;
  const totalMinutes = Math.round(
    (plays ?? []).reduce((sum, p) => sum + (p.duration_seconds ?? 180), 0) / 60,
  );

  // Top tracks (most played).
  const trackCounts = new Map<string, number>();
  for (const p of plays ?? []) {
    trackCounts.set(p.track_id, (trackCounts.get(p.track_id) ?? 0) + 1);
  }
  const topTrackIds = [...trackCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id]) => id);

  let topTracks: { id: string; title: string; drop_id: string; drop_title: string; artist_name: string; artwork_url: string | null; plays: number }[] = [];
  if (topTrackIds.length > 0) {
    const { data: trackData } = await admin
      .from("drop_tracks")
      .select("id, title, drop_id, drops(id, title, artwork_path, artist:artists!drops_artist_id_fkey(stage_name))")
      .in("id", topTrackIds);

    topTracks = (trackData ?? []).map((t) => {
      const drop = Array.isArray(t.drops) ? t.drops[0] : t.drops;
      const artist = drop ? (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) : null;
      return {
        id: t.id,
        title: t.title,
        drop_id: t.drop_id,
        drop_title: drop?.title ?? "",
        artist_name: artist?.stage_name ?? "",
        artwork_url: drop?.artwork_path ?? null,
        plays: trackCounts.get(t.id) ?? 0,
      };
    }).sort((a, b) => b.plays - a.plays);
  }

  // Top artists.
  const artistCounts = new Map<string, { name: string; plays: number }>();
  for (const t of topTracks) {
    const entry = artistCounts.get(t.artist_name);
    if (entry) {
      entry.plays += t.plays;
    } else {
      artistCounts.set(t.artist_name, { name: t.artist_name, plays: t.plays });
    }
  }
  const topArtists = [...artistCounts.values()].sort((a, b) => b.plays - a.plays).slice(0, 5);

  const year = new Date().getFullYear();

  return (
    <>
      <Nav role="fan">
        <NavLink href="/fans">My Music</NavLink>
      </Nav>
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
        <h1 className="mb-2 text-3xl font-bold">Your {year} in Review</h1>
        <p className="mb-8 text-sm text-muted">
          A summary of your listening on Preem this year.
        </p>

        {/* Stats */}
        <div className="mb-10 grid grid-cols-3 gap-4">
          <div className="rounded-xl border border-line bg-surface p-4 text-center">
            <div className="text-2xl font-bold text-accent">{totalPlays}</div>
            <div className="text-[11px] text-muted">Tracks played</div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 text-center">
            <div className="text-2xl font-bold text-accent">{uniqueTracks}</div>
            <div className="text-[11px] text-muted">Unique tracks</div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 text-center">
            <div className="text-2xl font-bold text-accent">{totalMinutes}</div>
            <div className="text-[11px] text-muted">Minutes listened</div>
          </div>
        </div>

        {/* Top tracks */}
        {topTracks.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-4 text-lg font-bold">Your top tracks</h2>
            <div className="divide-y divide-line rounded-xl border border-line">
              {topTracks.map((t, i) => (
                <div key={t.id} className="flex items-center gap-3 p-3">
                  <span className="w-6 text-center font-mono text-sm font-bold text-muted">
                    {i + 1}
                  </span>
                  <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    <Image
                      src={t.artwork_url || artworkFallback(t.id)}
                      alt={t.title}
                      fill
                      className="object-cover"
                      sizes="40px"
                      loading="lazy"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{t.title}</div>
                    <div className="truncate text-xs text-muted">{t.artist_name}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold">{t.plays}</div>
                    <div className="text-[11px] text-muted">plays</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Top artists */}
        {topArtists.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-4 text-lg font-bold">Your top artists</h2>
            <div className="divide-y divide-line rounded-xl border border-line">
              {topArtists.map((a, i) => (
                <div key={a.name} className="flex items-center gap-3 p-3">
                  <span className="w-6 text-center font-mono text-sm font-bold text-muted">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{a.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold">{a.plays}</div>
                    <div className="text-[11px] text-muted">plays</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {totalPlays === 0 && (
          <div className="rounded-xl border border-line bg-surface p-8 text-center">
            <p className="text-sm text-muted">
              No listening data yet. Start playing tracks and come back to see your stats!
            </p>
          </div>
        )}

        <div className="mt-8 flex items-center gap-4">
          <Link href="/fans" className="text-sm text-muted hover:text-paper">
            ← Back to My Music
          </Link>
          {totalPlays > 0 && (
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.share) {
                  navigator.share({
                    title: `My ${new Date().getFullYear()} on Preem`,
                    text: `I played ${totalPlays} tracks and listened for ${totalMinutes} minutes on Preem this year!`,
                    url: `${window.location.origin}/fans/wrapped`,
                  });
                } else {
                  navigator.clipboard.writeText(
                    `I played ${totalPlays} tracks and listened for ${totalMinutes} minutes on Preem this year! ${window.location.origin}/fans/wrapped`,
                  );
                }
              }}
              className="rounded-full border border-line px-4 py-2 text-xs font-bold text-muted transition-colors hover:text-paper"
            >
              Share
            </button>
          )}
        </div>
      </main>
    </>
  );
}
