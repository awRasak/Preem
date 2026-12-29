"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePlayer, type PlayerTrack } from "@/lib/player-context";
import { trackRecentlyPlayed } from "@/components/RecentlyPlayed";
import { FavoriteButton } from "@/components/FavoriteButton";
import { DownloadIcon } from "@/components/Icons";
import { artworkFallback } from "@/lib/placeholder";
import { PauseIcon, PlayIcon } from "@/components/Icons";
import { Spinner } from "@/components/Loader";
import { TrackDetailModal } from "./TrackDetailModal";

export function PlayerRow({
  dropId,
  trackId,
  title,
  artistName,
  artistId,
  artworkUrl,
  lyrics,
  lyricsLrc,
  sharePath,
  purchaseNote,
  queue,
}: {
  dropId: string;
  trackId: string;
  title: string;
  artistName: string;
  artistId: string;
  artworkUrl: string | null;
  lyrics?: string | null;
  lyricsLrc?: string | null;
  sharePath?: string;
  purchaseNote?: string;
  queue?: PlayerTrack[];
}) {
  const { track, playing, loading, error, play, toggle } = usePlayer();
  // This row plays the owned FULL track -- a playing preview of the same id
  // is not "current" here; tapping must load the full stream, not toggle it.
  const isCurrent = track?.trackId === trackId && !track?.preview;
  const isFailed = isCurrent && error;
  const [showModal, setShowModal] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);

  function handlePlayToggle(e: React.MouseEvent) {
    e.stopPropagation();
    // A failed load leaves a dead src on the audio element -- retrying via
    // toggle() would just resume silence, so re-run the full load instead.
    if (isCurrent && !error) {
      toggle();
    } else {
      play({ trackId, title, artistName, artistId, artworkUrl, lyrics, lyricsLrc }, queue);
      trackRecentlyPlayed({
        trackId,
        title,
        artistName,
        artistId,
        artworkUrl,
        trackPath: sharePath ?? `/drop/${dropId}`,
      });
    }
  }

  return (
    <>
      <div
        onClick={() => setShowModal(true)}
        className="flex cursor-pointer items-center gap-3.5 border-b border-line py-3 last:border-none"
      >
        <div className="relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-[10px] bg-surface-2">
          <Image src={artworkUrl || artworkFallback(trackId)} alt={title} fill className="object-cover" loading="lazy" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          <div className="mt-0.5 truncate text-xs text-muted">
            <Link
              href={`/artist/${artistId}`}
              onClick={(e) => e.stopPropagation()}
              className="hover:text-paper hover:underline"
            >
              {artistName}
            </Link>
            {purchaseNote && ` · ${purchaseNote}`}
          </div>
        </div>
        <FavoriteButton trackId={trackId} />
        {lyrics && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowLyrics((v) => !v);
            }}
            aria-label={showLyrics ? "Hide lyrics" : "Show lyrics"}
            title={showLyrics ? "Hide lyrics" : "Show lyrics"}
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-line text-xs text-muted transition-colors hover:border-line-strong hover:text-paper"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          </button>
        )}
        <button
          onClick={async (e) => {
            e.stopPropagation();
            try {
              const res = await fetch(`/api/fans/tracks/${trackId}/download`);
              if (!res.ok) return;
              const { url } = await res.json();
              const a = document.createElement("a");
              a.href = url;
              a.download = "";
              document.body.appendChild(a);
              a.click();
              a.remove();
            } catch {
              // ignore
            }
          }}
          aria-label="Download"
          title="Download"
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-line text-xs text-muted transition-colors hover:border-line-strong hover:text-paper"
        >
          <DownloadIcon className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={handlePlayToggle}
          disabled={isCurrent && loading}
          aria-label={isFailed ? "Playback failed — tap to retry" : undefined}
          title={isFailed ? "Playback failed — tap to retry" : undefined}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] border-paper text-xs disabled:opacity-50"
        >
          {isFailed ? (
            <span
              className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#ff4d6d] text-[8px] font-bold text-[#1a0d05]"
              aria-hidden="true"
            >
              !
            </span>
          ) : isCurrent && loading ? (
            <Spinner size="xs" />
          ) : isCurrent && playing ? (
            <PauseIcon className="h-3.5 w-3.5" />
          ) : (
            <PlayIcon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {showLyrics && lyrics && (
        <div className="mt-2 mb-2 rounded-lg border border-line bg-surface-2 p-3 text-xs text-paper/80 whitespace-pre-line max-h-48 overflow-y-auto">
          {lyrics}
        </div>
      )}

      {showModal && (
        <TrackDetailModal
          trackId={trackId}
          dropId={dropId}
          title={title}
          artistName={artistName}
          artistId={artistId}
          artworkUrl={artworkUrl}
          lyrics={lyrics}
          lyricsLrc={lyricsLrc}
          sharePath={sharePath}
          purchaseNote={purchaseNote}
          queue={queue}
          onClose={() => setShowModal(false)}
        />
      )}
    </>
  );
}
