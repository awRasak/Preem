"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/components/Icons";
import { Spinner } from "@/components/Loader";

// On-demand full-track playback for admin surfaces. The stream URL is
// fetched lazily (the /api/stream route already authorizes admins) so
// listing pages don't mint hundreds of signed URLs up front.
export function TrackPlayButton({
  trackId,
  title,
}: {
  trackId: string;
  title: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);

  async function toggle() {
    const audio = audioRef.current;
    if (audio && url) {
      if (playing) {
        audio.pause();
      } else {
        audio.play().catch(() => setPlaying(false));
      }
      return;
    }

    // First click: fetch the URL, then play.
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/stream/${trackId}`);
      if (!res.ok) throw new Error();
      const body = await res.json();
      if (!body.url) throw new Error();
      setUrl(body.url);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  // Auto-play once the URL is loaded.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !url) return;
    audio.play().catch(() => setPlaying(false));
  }, [url]);

  return (
    <span className="inline-block">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? `Pause ${title}` : `Play ${title}`}
        title={failed ? "Couldn't load audio — tap to retry" : undefined}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
          failed
            ? "border-[#ff4d6d] text-[#ff4d6d]"
            : playing
              ? "border-accent bg-accent/10 text-accent"
              : "border-line-strong text-muted hover:text-paper"
        }`}
      >
        {loading ? (
          <Spinner size="xs" />
        ) : playing ? (
          <PauseIcon className="h-3 w-3" />
        ) : (
          <PlayIcon className="h-3 w-3" />
        )}
      </button>
      {url && (
        <audio
          ref={audioRef}
          src={url}
          preload="none"
          className="hidden"
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => {
            setPlaying(false);
            setFailed(true);
          }}
        />
      )}
    </span>
  );
}
