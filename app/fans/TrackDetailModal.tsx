"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import Image from "next/image";
import Link from "next/link";
import { usePlayer, type PlayerTrack } from "@/lib/player-context";
import { artworkFallback } from "@/lib/placeholder";
import { activeLrcLine, parseLrc } from "@/lib/lrc";
import { DownloadIcon, PauseIcon, PlayIcon } from "@/components/Icons";
import { Spinner } from "@/components/Loader";
import { ShareDropButton } from "@/app/artist/drops/[id]/ShareDropButton";
import { FavoriteButton } from "@/components/FavoriteButton";

export function TrackDetailModal({
  trackId,
  dropId,
  title,
  artistName,
  artistId,
  artworkUrl,
  lyrics,
  lyricsLrc,
  sharePath,
  purchaseNote,
  queue,
  onClose,
}: {
  trackId: string;
  dropId: string;
  title: string;
  artistName: string;
  artistId: string;
  artworkUrl: string | null;
  lyrics?: string | null;
  lyricsLrc?: string | null;
  sharePath?: string;
  purchaseNote?: string;
  queue?: PlayerTrack[];
  onClose: () => void;
}) {
  const { track, playing, loading, error, currentTime, seek, play, toggle } = usePlayer();
  // Full-track modal -- a playing preview of the same id is not "current".
  const isCurrent = track?.trackId === trackId && !track?.preview;
  const isFailed = isCurrent && error;
  const dialogRef = useDialogA11y({ open: true, onClose });
  const [downloading, setDownloading] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [rating, setRating] = useState(0);
  const [startingRadio, setStartingRadio] = useState(false);
  const lrcLines = useMemo(() => (lyricsLrc ? parseLrc(lyricsLrc) : []), [lyricsLrc]);
  // currentTime only describes this track while it's the one actually
  // loaded/playing; otherwise nothing should be highlighted as active.
  const activeIndex = isCurrent && lrcLines.length > 0 ? activeLrcLine(lrcLines, currentTime) : -1;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    fetch(`/api/fans/ratings?trackId=${trackId}`)
      .then((r) => r.json())
      .then((body) => setRating(body.rating ?? 0))
      .catch(() => {});
  }, [trackId]);

  function handlePlayToggle() {
    // A failed load leaves a dead src on the audio element -- retrying via
    // toggle() would just resume silence, so re-run the full load instead.
    if (isCurrent && !error) {
      toggle();
    } else {
      play({ trackId, title, artistName, artistId, artworkUrl, lyrics, lyricsLrc }, queue);
    }
  }

  async function handleSaveOffline() {
    setSavingOffline(true);
    try {
      // Fetch the signed URL, then fetch the audio bytes — both go through
      // the service worker which caches them for offline playback.
      const res = await fetch(`/api/fans/tracks/${trackId}/download`);
      if (!res.ok) return;
      const { url } = await res.json();
      const audioRes = await fetch(url);
      if (audioRes.ok) {
        setSavedOffline(true);
      }
    } finally {
      setSavingOffline(false);
    }
  }

  async function handleRate(newRating: number) {
    const prev = rating;
    setRating(newRating === rating ? 0 : newRating);
    try {
      const res = await fetch("/api/fans/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId, rating: newRating === rating ? 0 : newRating }),
      });
      if (!res.ok) setRating(prev);
    } catch {
      setRating(prev);
    }
  }

  async function handleStartRadio() {
    setStartingRadio(true);
    try {
      const res = await fetch(`/api/fans/radio?trackId=${trackId}`);
      if (!res.ok) return;
      const { tracks } = await res.json();
      if (!tracks || tracks.length === 0) return;
      play(
        {
          trackId: tracks[0].trackId,
          title: tracks[0].title,
          artistName: tracks[0].artistName,
          artistId: tracks[0].artistId,
          artworkUrl: tracks[0].artworkUrl,
          lyrics: tracks[0].lyrics,
          lyricsLrc: tracks[0].lyricsLrc,
          collectionTitle: `Radio: ${title}`,
        },
        tracks.map((t: { trackId: string; title: string; artistName: string; artistId: string; artworkUrl: string | null; lyrics: string | null; lyricsLrc: string | null }) => ({
          trackId: t.trackId,
          title: t.title,
          artistName: t.artistName,
          artistId: t.artistId,
          artworkUrl: t.artworkUrl,
          lyrics: t.lyrics,
          lyricsLrc: t.lyricsLrc,
          collectionTitle: `Radio: ${title}`,
        })),
      );
      onClose();
    } finally {
      setStartingRadio(false);
    }
  }

  async function handleDownload() {
    setDownloading(true);
    try {
      const res = await fetch(`/api/fans/tracks/${trackId}/download`);
      if (!res.ok) return;
      const { url } = await res.json();
      // Fetch the file into memory and save it via an in-page anchor rather
      // than navigating to the signed URL -- navigating away often just
      // opens/plays the file inline (especially on mobile) instead of
      // saving it, and takes the fan out of the app.
      const audioRes = await fetch(url);
      const blob = await audioRes.blob();
      const objectUrl = URL.createObjectURL(blob);
      const ext = url.split("?")[0].split(".").pop() || "mp3";
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = `${title}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (!dialogRef.current?.contains(e.target as Node)) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-xl border border-line-strong bg-surface p-5"
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
            <Image src={artworkUrl || artworkFallback(trackId)} alt={title} fill className="object-cover" loading="lazy" />
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-muted hover:text-paper"
          >
            ✕
          </button>
        </div>

        <h2 className="mb-1 text-lg font-bold leading-tight">{title}</h2>
        <Link
          href={`/artist/${artistId}`}
          className="text-sm text-muted hover:text-paper hover:underline"
        >
          {artistName}
        </Link>
        {purchaseNote && <p className="mt-1 text-[11px] text-muted">{purchaseNote}</p>}

        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={handlePlayToggle}
            disabled={isCurrent && loading}
            aria-label={isFailed ? "Playback failed — tap to retry" : undefined}
            title={isFailed ? "Playback failed — tap to retry" : undefined}
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] border-paper text-sm disabled:opacity-50"
          >
            {isFailed ? (
              <span
                className="flex h-4 w-4 items-center justify-center rounded-full bg-[#ff4d6d] text-[9px] font-bold text-[#1a0d05]"
                aria-hidden="true"
              >
                !
              </span>
            ) : isCurrent && loading ? (
              <Spinner size="xs" />
            ) : isCurrent && playing ? (
              <PauseIcon className="h-4 w-4" />
            ) : (
              <PlayIcon className="h-4 w-4" />
            )}
          </button>
          <ShareDropButton dropId={dropId} path={sharePath} title={title} />
          <FavoriteButton trackId={trackId} size="md" />
          <button
            onClick={() => handleRate(1)}
            className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] text-sm transition-colors ${
              rating === 1 ? "border-[#34d399] text-[#34d399]" : "border-paper text-muted hover:text-paper"
            }`}
            aria-label="Thumbs up"
          >
            👍
          </button>
          <button
            onClick={() => handleRate(-1)}
            className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] text-sm transition-colors ${
              rating === -1 ? "border-[#ff4d6d] text-[#ff4d6d]" : "border-paper text-muted hover:text-paper"
            }`}
            aria-label="Thumbs down"
          >
            👎
          </button>
          <button
            onClick={handleStartRadio}
            disabled={startingRadio}
            className="flex h-11 flex-shrink-0 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-paper px-3 text-xs font-bold text-muted transition-colors hover:text-paper disabled:opacity-50"
            aria-label="Start radio"
          >
            {startingRadio ? <Spinner size="xs" /> : "Radio"}
          </button>
          <button
            onClick={handleDownload}
            disabled={downloading}
            aria-label="Download"
            title="Download"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] border-paper text-sm disabled:opacity-50"
          >
            {downloading ? <Spinner size="xs" /> : <DownloadIcon className="h-4 w-4" />}
          </button>
          <button
            onClick={handleSaveOffline}
            disabled={savingOffline || savedOffline}
            aria-label={savedOffline ? "Saved for offline" : "Save for offline"}
            title={savedOffline ? "Saved for offline" : "Save for offline"}
            className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] text-sm disabled:opacity-50 ${
              savedOffline ? "border-[#34d399] text-[#34d399]" : "border-paper"
            }`}
          >
            {savingOffline ? (
              <Spinner size="xs" />
            ) : savedOffline ? (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            )}
          </button>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <p className="mb-2 text-[10.5px] font-bold uppercase tracking-wide text-muted">Lyrics</p>
          {lrcLines.length > 0 ? (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {lrcLines.map((line, i) =>
                line.text ? (
                  <button
                    key={`${line.time}-${i}`}
                    onClick={() => isCurrent && seek(line.time)}
                    disabled={!isCurrent}
                    className={`block w-full text-left text-sm leading-relaxed transition-colors ${
                      i === activeIndex
                        ? "font-bold text-paper"
                        : isCurrent
                          ? "text-paper/60 hover:text-paper/90"
                          : "text-paper/90"
                    }`}
                  >
                    {line.text}
                  </button>
                ) : null,
              )}
            </div>
          ) : lyrics ? (
            <p className="max-h-64 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-paper/90">
              {lyrics}
            </p>
          ) : (
            <p className="text-sm text-muted">No lyrics added for this track yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
