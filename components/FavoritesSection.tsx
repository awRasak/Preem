"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePlayer } from "@/lib/player-context";
import { artworkFallback } from "@/lib/placeholder";
import { dropPath, trackPath } from "@/lib/slug";
import { FavoriteButton } from "@/components/FavoriteButton";

type FavTrack = {
  id: string;
  title: string;
  drop_id: string;
  drop_title: string;
  artist_name: string;
  artist_id: string;
  artwork_url: string | null;
};

// Shows the fan's hearted tracks. Renders nothing when empty.
export function FavoritesSection() {
  const [tracks, setTracks] = useState<FavTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const { play } = usePlayer();

  useEffect(() => {
    fetch("/api/fans/favorites")
      .then((r) => r.json())
      .then((body) => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setTracks(body.tracks ?? []);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <section className="mb-10">
        <h2 className="mb-4 text-lg font-bold">Your favorites</h2>
        <div className="divide-y divide-line rounded-xl border border-line">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 p-3">
              <div className="h-10 w-10 flex-shrink-0 animate-pulse rounded-lg bg-surface-2" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface-2" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-surface-2" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (tracks.length === 0) return null;

  return (
    <section className="mb-10">
      <h2 className="mb-4 text-lg font-bold">Your favorites</h2>
      <div className="divide-y divide-line rounded-xl border border-line">
        {tracks.map((t) => (
          <div key={t.id} className="flex items-center gap-3 p-3">
            <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
              <Image
                src={t.artwork_url || artworkFallback(t.id)}
                alt={t.title}
                fill
                className="object-cover"
                sizes="40px"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{t.title}</div>
              <div className="truncate text-xs text-muted">{t.artist_name}</div>
            </div>
            <FavoriteButton trackId={t.id} />
            <button
              type="button"
              onClick={() =>
                play(
                  {
                    trackId: t.id,
                    title: t.title,
                    artistName: t.artist_name,
                    artistId: t.artist_id,
                    artworkUrl: t.artwork_url,
                  },
                  tracks.map((x) => ({
                    trackId: x.id,
                    title: x.title,
                    artistName: x.artist_name,
                    artistId: x.artist_id,
                    artworkUrl: x.artwork_url,
                  })),
                )
              }
              className="flex h-9 w-9 items-center justify-center rounded-full border border-paper text-xs"
            >
              ▶
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
