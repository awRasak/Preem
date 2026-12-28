"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Loader";
import { Badge } from "@/components/Badge";

const OUTCOME_BADGE = {
  approved: { status: "live", label: "Approved" },
  rejected: { status: "closed", label: "Rejected" },
  cancelled: { status: "closed", label: "Withdrawn" },
} as const;

export function AudioChangeRequestRow({
  id,
  artistName,
  dropTitle,
  trackTitle,
  reason,
  createdAt,
  previewUrl,
  liveUrl,
  status,
}: {
  id: string;
  artistName: string;
  dropTitle: string;
  trackTitle: string;
  reason: string;
  createdAt: string;
  previewUrl: string | null;
  liveUrl: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playingPreview, setPlayingPreview] = useState(false);
  const [playingLive, setPlayingLive] = useState(false);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const liveRef = useRef<HTMLAudioElement | null>(null);

  async function review(status: "approved" | "rejected") {
    if (!window.confirm(`${status === "approved" ? "Approve" : "Reject"} this audio change?`)) return;
    setLoading(status);
    setError(null);
    const res = await fetch(`/api/admin/track-change-requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setLoading(null);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not review.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="border-b border-line py-4 last:border-none">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-bold">
          {artistName} <span className="font-normal text-muted">· {dropTitle}</span>
      {error && <div className="mt-1 text-xs text-[#ff4d6d]">{error}</div>}
        </div>
        <div className="text-[11px] text-muted">
          Audio ·{" "}
          {new Date(createdAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </div>
      </div>
      <div className="mb-1.5 text-xs font-bold text-accent">{trackTitle}</div>
      <p className="mb-3 text-sm text-muted">
        <span className="font-bold text-paper">Reason:</span> {reason}
      </p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            Replacement
          </p>
          {previewUrl ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const audio = previewRef.current;
                  if (!audio) return;
                  if (playingPreview) {
                    audio.pause();
                  } else {
                    audio.play().catch(() => setPlayingPreview(false));
                  }
                }}
                className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-line-strong text-muted hover:text-paper"
              >
                {playingPreview ? "⏸" : "▶"}
              </button>
              <audio
                ref={previewRef}
                src={previewUrl}
                preload="none"
                className="hidden"
                onPlaying={() => setPlayingPreview(true)}
                onPause={() => setPlayingPreview(false)}
                onEnded={() => setPlayingPreview(false)}
              />
            </>
          ) : (
            <p className="text-xs text-muted">Replacement audio unavailable.</p>
          )}
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            Current live version
          </p>
          {liveUrl ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const audio = liveRef.current;
                  if (!audio) return;
                  if (playingLive) {
                    audio.pause();
                  } else {
                    audio.play().catch(() => setPlayingLive(false));
                  }
                }}
                className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-line-strong text-muted hover:text-paper"
              >
                {playingLive ? "⏸" : "▶"}
              </button>
              <audio
                ref={liveRef}
                src={liveUrl}
                preload="none"
                className="hidden"
                onPlaying={() => setPlayingLive(true)}
                onPause={() => setPlayingLive(false)}
                onEnded={() => setPlayingLive(false)}
              />
            </>
          ) : (
            <p className="text-xs text-muted">Live audio unavailable.</p>
          )}
        </div>
      </div>
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={loading !== null}
            onClick={() => review("rejected")}
            className="!px-3 !py-1.5 text-xs"
          >
            {loading === "rejected" ? (
              <span className="inline-flex items-center gap-2">
                <Spinner size="xs" /> Rejecting…
              </span>
            ) : (
              "Reject"
            )}
          </Button>
          <Button
            variant="primary"
            disabled={loading !== null}
            onClick={() => review("approved")}
            className="!px-3 !py-1.5 text-xs"
          >
            {loading === "approved" ? (
              <span className="inline-flex items-center gap-2">
                <Spinner size="xs" tone="current" /> Approving…
              </span>
            ) : (
              "Approve & swap"
            )}
          </Button>
        </div>
      ) : (
        <Badge status={OUTCOME_BADGE[status].status}>
          {OUTCOME_BADGE[status].label}
        </Badge>
      )}
    </div>
  );
}
