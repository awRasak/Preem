import Link from "next/link";
import Image from "next/image";
import { Nav, NavLink } from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { artworkFallback } from "@/lib/placeholder";
import { dropPath } from "@/lib/slug";
import { GENRES, genreLabel } from "@/lib/genres";
import type { Drop } from "@/lib/types";

export const revalidate = 60;

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string }>;
}) {
  const { genre: selectedGenre } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user: fan },
  } = await supabase.auth.getUser();

  const admin = createAdminClient();

  const { data: drops } = await admin
    .from("drops")
    .select("id, title, genre, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(60);

  type DropRow = Drop & { artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null };

  const dropsByGenre = new Map<string, DropRow[]>();
  for (const d of (drops ?? []) as unknown as DropRow[]) {
    const g = d.genre ?? "other";
    const list = dropsByGenre.get(g) ?? [];
    list.push(d);
    dropsByGenre.set(g, list);
  }

  // If a genre is selected, show only that genre's drops.
  const filteredGenre = selectedGenre && GENRES.some((g) => g.value === selectedGenre) ? selectedGenre : null;
  const displayGenres = filteredGenre ? [GENRES.find((g) => g.value === filteredGenre)!] : GENRES;

  return (
    <>
      <Nav role="fan" searchable>
        <NavLink href="/fans">My Music</NavLink>
        {fan && <NavLink href="/fans/search">Search</NavLink>}
      </Nav>
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold">
            {filteredGenre ? genreLabel(filteredGenre as Parameters<typeof genreLabel>[0]) : "Browse"}
          </h1>
          {filteredGenre && (
            <Link href="/fans/browse" className="text-xs font-bold text-accent underline">
              ← All genres
            </Link>
          )}
        </div>

        {/* Genre grid (only show when no genre selected) */}
        {!filteredGenre && (
          <section className="mb-10">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {GENRES.map((g) => {
                const count = dropsByGenre.get(g.value)?.length ?? 0;
                return (
                  <Link
                    key={g.value}
                    href={`/fans/browse?genre=${g.value}`}
                    prefetch={false}
                    className="group relative overflow-hidden rounded-xl border border-line bg-surface-2 p-4 transition-colors hover:border-line-strong"
                  >
                    <div className="text-sm font-bold">{g.label}</div>
                    <div className="mt-1 text-xs text-muted">
                      {count} drop{count === 1 ? "" : "s"}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Drops by genre */}
        {displayGenres.map((g) => {
          const genreDrops = dropsByGenre.get(g.value);
          if (!genreDrops || genreDrops.length === 0) return null;
          return (
            <section key={g.value} className="mb-10">
              {!filteredGenre && <h2 className="mb-4 text-lg font-bold">{g.label}</h2>}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                {genreDrops.map((drop) => {
                  const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
                  const artistName = artist?.stage_name ?? "";
                  const href = artistName
                    ? dropPath(artistName, drop.title)
                    : `/drop/${drop.id}`;
                  return (
                    <Link key={drop.id} href={href} prefetch={false} className="group block">
                      <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
                        <Image
                          src={drop.artwork_path || artworkFallback(drop.id)}
                          alt={drop.title}
                          fill
                          className="object-cover transition-transform group-hover:scale-105"
                          sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                        />
                      </div>
                      <div className="mt-2">
                        <div className="truncate text-sm font-medium">{drop.title}</div>
                        <div className="truncate text-xs text-muted">{artistName}</div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>
    </>
  );
}
