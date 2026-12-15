"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Field, Input } from "@/components/Field";
import { formatNaira } from "@/lib/format";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { curatorPlatformLabel, campaignStatusLabel } from "@/lib/curator-marketplace";

export type MarketplaceDrop = {
  id: string;
  title: string;
  tracks: { id: string; title: string }[];
};

type Curator = {
  id: string;
  name: string;
  playlist_name: string;
  playlist_url: string;
  platform: string;
  genre: string;
  followers_count: number;
  bio: string | null;
};

type Campaign = {
  id: string;
  fee_kobo: number;
  status: string;
  streams_delivered: number;
  starts_at: string | null;
  ends_at: string | null;
  placement_proof_url: string | null;
  curators: { name: string; playlist_name: string; platform: string } | null;
};

const PLATFORMS = ["spotify", "apple_music", "boomplay", "audiomack", "other"] as const;

export function CuratorMarketplace({ drops }: { drops: MarketplaceDrop[] }) {
  const [curators, setCurators] = useState<Curator[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [platform, setPlatform] = useState("");
  const [genre, setGenre] = useState("");
  const [minFollowers, setMinFollowers] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [bookingCurator, setBookingCurator] = useState<Curator | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const params = new URLSearchParams();
      if (platform) params.set("platform", platform);
      if (genre) params.set("genre", genre);
      if (minFollowers) params.set("minFollowers", minFollowers);
      const [cRes, pRes] = await Promise.all([
        fetch(`/api/artist/curators?${params}`),
        fetch("/api/artist/curator-campaigns"),
      ]);
      const cBody = await cRes.json().catch(() => null);
      const pBody = await pRes.json().catch(() => null);
      if (cancelled) return;
      if (cRes.ok) setCurators(cBody.curators ?? []);
      if (pRes.ok) setCampaigns(pBody.campaigns ?? []);
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [platform, genre, minFollowers, refreshKey]);

  const visibleCurators = curators;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold">Curators</h1>
        <p className="mt-1 max-w-2xl text-xs text-muted">
          Browse approved playlist curators and book a placement for one of your
          releases. You agree the fee with the curator and pay them directly.
          Preem keeps the record of each campaign and its results.
        </p>
      </div>

      {notice && (
        <p className="mb-4 rounded-lg border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-400">
          {notice}
        </p>
      )}
      {error && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">
          {error}
        </p>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Field label="Platform">
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
          >
            <option value="">Any platform</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {curatorPlatformLabel(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Genre">
          <Input value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="Afrobeats" />
        </Field>
        <Field label="Min followers">
          <Input
            type="number"
            min={0}
            value={minFollowers}
            onChange={(e) => setMinFollowers(e.target.value)}
            placeholder="0"
          />
        </Field>
      </div>

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
        Curators {loading ? "" : `(${visibleCurators.length})`}
      </h2>
      {!loading && visibleCurators.length === 0 && (
        <p className="mb-8 text-sm text-muted">No curators match these filters yet.</p>
      )}
      <ul className="mb-10 divide-y divide-line rounded-xl border border-line">
        {visibleCurators.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <a
                href={c.playlist_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-bold text-accent underline underline-offset-2"
              >
                {c.playlist_name}
              </a>
              <div className="text-xs text-muted">
                {curatorPlatformLabel(c.platform)} · {c.genre} · {c.followers_count.toLocaleString("en-NG")} followers
              </div>
              <div className="text-xs text-muted">Curated by {c.name}</div>
              {c.bio && <p className="mt-1 text-xs text-muted">{c.bio}</p>}
            </div>
            <Button className="!px-4 !py-2 text-xs" onClick={() => setBookingCurator(c)}>
              Book placement
            </Button>
          </li>
        ))}
      </ul>

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
        Your placements ({campaigns.length})
      </h2>
      {campaigns.length === 0 ? (
        <p className="text-sm text-muted">No placements booked yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {campaigns.map((c) => {
            const status = campaignStatusLabel(c.status as Parameters<typeof campaignStatusLabel>[0]);
            return (
              <li key={c.id} className="p-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold">{c.curators?.playlist_name ?? "Playlist"}</span>
                  <span className="text-xs text-muted">{status.label}</span>
                </div>
                <div className="mt-1 text-xs text-muted">
                  {c.curators?.name} · Fee {formatNaira(c.fee_kobo)} · Streams reported {c.streams_delivered.toLocaleString("en-NG")}
                </div>
                {c.placement_proof_url && (
                  <a
                    href={c.placement_proof_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block text-xs text-accent underline underline-offset-2"
                  >
                    Placement proof
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {bookingCurator && (
        <BookingDialog
          curator={bookingCurator}
          drops={drops}
          onClose={() => setBookingCurator(null)}
          onBooked={(name) => {
            setBookingCurator(null);
            setNotice(`Placement booked with ${name}. Pay the curator directly and keep their proof of placement.`);
            setError(null);
            setRefreshKey((k) => k + 1);
          }}
          onError={(message) => setError(message)}
        />
      )}
    </div>
  );
}

function BookingDialog({
  curator,
  drops,
  onClose,
  onBooked,
  onError,
}: {
  curator: Curator;
  drops: MarketplaceDrop[];
  onClose: () => void;
  onBooked: (curatorName: string) => void;
  onError: (message: string) => void;
}) {
  const dialogRef = useDialogA11y({ open: true, onClose });
  const [dropId, setDropId] = useState(drops[0]?.id ?? "");
  const [trackId, setTrackId] = useState("");
  const [feeNaira, setFeeNaira] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedDrop = drops.find((d) => d.id === dropId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const naira = Number(feeNaira);
    if (!dropId) return setFormError("Choose a release.");
    if (!Number.isFinite(naira) || naira <= 0) return setFormError("Enter the fee you agreed with the curator.");
    setSubmitting(true);
    try {
      const res = await fetch("/api/artist/curator-campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curatorId: curator.id,
          dropId,
          trackId: trackId || null,
          feeKobo: Math.round(naira * 100),
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setFormError(body?.error || "Could not book this placement.");
        return;
      }
      onBooked(curator.name);
    } catch {
      onError("Could not book this placement. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-title"
        className="w-full max-w-md rounded-xl border border-line-strong bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="booking-title" className="text-base font-bold">
          Book placement on {curator.playlist_name}
        </h3>
        <p className="mt-1 text-xs text-muted">
          You pay {curator.name} directly. Enter the fee you agreed.
        </p>

        <form onSubmit={submit} className="mt-4 space-y-3">
          <Field label="Release">
            <select
              value={dropId}
              onChange={(e) => {
                setDropId(e.target.value);
                setTrackId("");
              }}
              className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
            >
              {drops.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </Field>
          {selectedDrop && selectedDrop.tracks.length > 1 && (
            <Field label="Track (optional, leave empty for the whole release)">
              <select
                value={trackId}
                onChange={(e) => setTrackId(e.target.value)}
                className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
              >
                <option value="">Whole release</option>
                {selectedDrop.tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Agreed fee (₦)">
            <Input
              type="number"
              min={1}
              value={feeNaira}
              onChange={(e) => setFeeNaira(e.target.value)}
              placeholder="5000"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts (optional)">
              <Input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </Field>
            <Field label="Ends (optional)">
              <Input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
            </Field>
          </div>

          {formError && <p className="text-xs text-red-400">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={onClose} className="!px-4 !py-2 text-xs">
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="!px-4 !py-2 text-xs">
              {submitting ? "Booking…" : "Confirm placement"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
