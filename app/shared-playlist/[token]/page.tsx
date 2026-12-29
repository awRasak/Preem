import Link from "next/link";
import Image from "next/image";
import { Nav, NavLink } from "@/components/Nav";
import { artworkFallback } from "@/lib/placeholder";

export const revalidate = 0;

export default async function SharedPlaylistPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const res = await fetch(
    `${process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng"}/api/fans/shared-playlists/${token}`,
    { cache: "no-store" },
  );

  if (!res.ok) {
    return (
      <>
        <Nav role="fan">
          <NavLink href="/fans">My Music</NavLink>
        </Nav>
        <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
          <h1 className="mb-4 text-2xl font-bold">Playlist not found</h1>
          <p className="text-sm text-muted">
            This playlist may have been deleted or the link is invalid.
          </p>
        </main>
      </>
    );
  }

  const { playlist, tracks } = await res.json();

  return (
    <>
      <Nav role="fan">
        <NavLink href="/fans">My Music</NavLink>
      </Nav>
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
        <h1 className="mb-2 text-2xl font-bold">{playlist.name}</h1>
        <p className="mb-6 text-sm text-muted">
          Shared playlist · {tracks.length} track{tracks.length === 1 ? "" : "s"}
        </p>

        {tracks.length === 0 ? (
          <p className="text-sm text-muted">No tracks yet. Be the first to add one!</p>
        ) : (
          <div className="divide-y divide-line rounded-xl border border-line">
            {tracks.map((t: { track_id: string; drop_tracks: { id: string; title: string; drops: { id: string; title: string; artwork_path: string | null; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null } | { id: string; title: string; artwork_path: string | null; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null }[] | null } | { id: string; title: string; drops: { id: string; title: string; artwork_path: string | null; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null } | { id: string; title: string; artwork_path: string | null; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null }[] | null }[] | null }) => {
              const track = Array.isArray(t.drop_tracks) ? t.drop_tracks[0] : t.drop_tracks;
              const drop = track ? (Array.isArray(track.drops) ? track.drops[0] : track.drops) : null;
              const artist = drop ? (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) : null;
              return (
                <div key={t.track_id} className="flex items-center gap-3 p-3">
                  <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    <Image
                      src={drop?.artwork_path || artworkFallback(t.track_id)}
                      alt={track?.title ?? "Track"}
                      fill
                      className="object-cover"
                      sizes="40px"
                      loading="lazy"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{track?.title ?? "Track"}</div>
                    <div className="truncate text-xs text-muted">
                      {[artist?.stage_name, drop?.title].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-6">
          <Link href="/fans" className="text-sm text-muted hover:text-paper">
            ← Back to My Music
          </Link>
        </div>
      </main>
    </>
  );
}
