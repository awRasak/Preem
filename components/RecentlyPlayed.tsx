"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { usePlayer } from "@/lib/player-context";
import { artworkFallback } from "@/lib/placeholder";

// Tracks the last few played tracks in localStorage so fans can pick up
// where they left off. Stored as a JSON array of { trackId, title, artistName,
// artistId, artworkUrl, trackPath } — enough to render a row and resume.
const STORAGE_KEY = "preem_recently_played";
const MAX_ITEMS = 5;

export type RecentTrack = {
  trackId: string;
  title: string;
  artistName: string;
  artistId: string;
  artworkUrl: string | null;
  trackPath: string;
};

export function trackRecentlyPlayed(track: RecentTrack) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list: RecentTrack[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((t) => t.trackId !== track.trackId);
    const next = [track, ...filtered].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function useRecentlyPlayed(): RecentTrack[] {
  const [items, setItems] = useState<RecentTrack[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setItems(raw ? JSON.parse(raw) : []);
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setItems([]);
    }
  }, []);
  return items;
}

export function RecentlyPlayed() {
  const items = useRecentlyPlayed();
  const { play } = usePlayer();

  // Show nothing while loading (items start empty).
  if (items.length === 0) return null;

  return (
    <section className="mb-10">
      <h2 className="mb-4 text-lg font-bold">Recently played</h2>
      <div className="divide-y divide-line rounded-xl border border-line">
        {items.map((t) => (
          <button
            key={t.trackId}
            type="button"
            onClick={() =>
              play(
                {
                  trackId: t.trackId,
                  title: t.title,
                  artistName: t.artistName,
                  artistId: t.artistId,
                  artworkUrl: t.artworkUrl,
                },
                items.map((x) => ({
                  trackId: x.trackId,
                  title: x.title,
                  artistName: x.artistName,
                  artistId: x.artistId,
                  artworkUrl: x.artworkUrl,
                })),
              )
            }
            className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-surface-2/50"
          >
            <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
              <Image
                src={t.artworkUrl || artworkFallback(t.trackId)}
                alt={t.title}
                fill
                className="object-cover"
                sizes="40px"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{t.title}</div>
              <div className="truncate text-xs text-muted">{t.artistName}</div>
            </div>
            <span className="text-xs text-muted">▶</span>
          </button>
        ))}
      </div>
    </section>
  );
}
