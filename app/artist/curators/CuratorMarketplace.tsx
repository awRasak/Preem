"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Field, Input } from "@/components/Field";
import { Spinner } from "@/components/Loader";
import { formatNaira } from "@/lib/format";
import { launchPayment } from "@/lib/payment-popup";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { curatorPlatformLabel, campaignStatusLabel } from "@/lib/curator-marketplace";
import { artistTotalKobo } from "@/lib/curator-pricing";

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
  rate_kobo: number | null;
};

type Campaign = {
  id: string;
  fee_kobo: number;
  curator_rate_kobo: number | null;
  status: string;
  payment_status: string;
  payout_status: string;
  streams_delivered: number;
  placement_proof_url: string | null;
  curators: { name: string; playlist_name: string; platform: string } | null;
};

const PLATFORMS = ["spotify", "apple_music", "boomplay", "audiomack", "other"] as const;
const POLL_MS = 2500;
const POLL_TRIES = 48;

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
  const [payingId, setPayingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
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

  async function fetchCampaigns(): Promise<Campaign[]> {
    const res = await fetch("/api/artist/curator-campaigns");
    const body = await res.json().catch(() => null);
    const list: Campaign[] = res.ok ? (body.campaigns ?? []) : [];
    setCampaigns(list);
    return list;
  }

  // The gateway webhook marks the placement paid. Poll until it lands, the
  // same way the distribution unlock waits for its confirmation.
  async function waitForPaid(campaignId: string): Promise<boolean> {
    for (let i = 0; i < POLL_TRIES; i++) {
      const list = await fetchCampaigns();
      const found = list.find((c) => c.id === campaignId);
      if (found?.payment_status === "paid") return true;
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    return false;
  }

  async function startPayment(campaignId: string) {
    setError(null);
    setNotice(null);
    setPayingId(campaignId);
    const res = await fetch(`/api/artist/curator-campaigns/${campaignId}/pay`, { method: "POST" });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) {
      setError(body?.error ?? "Could not start payment.");
      setPayingId(null);
      return;
    }
    await launchPayment(
      {
        gateway: body.gateway,
        reference: body.reference,
        amountKobo: body.amountKobo,
        publicKey: body.publicKey,
        email: body.email,
      },
      {
        onSuccess: async () => {
          setPayingId(null);
          setConfirmingId(campaignId);
          const paid = await waitForPaid(campaignId);
          setConfirmingId(null);
          if (paid) {
            setNotice("Payment received. Your placement is live and the curator has been notified.");
          } else {
            setError("Payment received, but confirmation is taking longer than usual. It updates here automatically.");
          }
        },
        onCancel: () => setPayingId(null),
        onError: (message) => {
          setError(message);
          setPayingId(null);
        },
      },
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold">Curators</h1>
        <p className="mt-1 max-w-2xl text-xs text-muted">
          Book a placement for one of your releases. You pay Preem through
          checkout, and Preem pays the curator. Each placement&apos;s price is the
          curator&apos;s rate plus a 20% Preem fee, shown before you pay.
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
        Curators {loading ? "" : `(${curators.length})`}
      </h2>
      {!loading && curators.length === 0 && (
        <p className="mb-8 text-sm text-muted">No curators match these filters yet.</p>
      )}
      <ul className="mb-10 divide-y divide-line rounded-xl border border-line">
        {curators.map((c) => (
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
            <div className="flex items-center gap-3">
              {c.rate_kobo ? (
                <span className="text-right text-xs">
                  <span className="block font-bold">{formatNaira(artistTotalKobo(c.rate_kobo))}</span>
                  <span className="block text-muted">per placement</span>
                </span>
              ) : (
                <span className="text-xs text-muted">No rate yet</span>
              )}
              <Button
                className="!px-4 !py-2 text-xs"
                disabled={!c.rate_kobo}
                onClick={() => setBookingCurator(c)}
              >
                Book placement
              </Button>
            </div>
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
            const needsPayment = c.status === "pending" && c.payment_status === "unpaid";
            return (
              <li key={c.id} className="p-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold">{c.curators?.playlist_name ?? "Playlist"}</span>
                  <span className="text-xs text-muted">
                    {needsPayment ? "Awaiting payment" : status.label}
                  </span>
                </div>
                <div className="mt-1 text-xs text-muted">
                  {c.curators?.name} · You pay {formatNaira(c.fee_kobo)} · Streams reported{" "}
                  {c.streams_delivered.toLocaleString("en-NG")}
                </div>
                {needsPayment && (
                  <div className="mt-2">
                    <Button
                      className="!px-3 !py-1.5 text-xs"
                      disabled={payingId !== null || confirmingId !== null}
                      onClick={() => startPayment(c.id)}
                    >
                      {payingId === c.id ? "Opening checkout…" : `Pay ${formatNaira(c.fee_kobo)}`}
                    </Button>
                  </div>
                )}
                {confirmingId === c.id && (
                  <p className="mt-2 inline-flex items-center gap-2 text-xs text-muted">
                    <Spinner size="xs" /> Confirming payment…
                  </p>
                )}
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
          onBooked={async (campaignId) => {
            setBookingCurator(null);
            setRefreshKey((k) => k + 1);
            await startPayment(campaignId);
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
  onBooked: (campaignId: string) => void;
  onError: (message: string) => void;
}) {
  const dialogRef = useDialogA11y({ open: true, onClose });
  const [dropId, setDropId] = useState(drops[0]?.id ?? "");
  const [trackId, setTrackId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedDrop = drops.find((d) => d.id === dropId);
  const rate = curator.rate_kobo ?? 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!dropId) return setFormError("Choose a release.");
    setSubmitting(true);
    try {
      const res = await fetch("/api/artist/curator-campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curatorId: curator.id,
          dropId,
          trackId: trackId || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.campaign?.id) {
        setFormError(body?.error || "Could not book this placement.");
        return;
      }
      onBooked(body.campaign.id as string);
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

        <div className="mt-3 rounded-lg bg-surface-2 p-3 text-xs">
          <div className="flex justify-between">
            <span className="text-muted">Curator rate</span>
            <span className="font-mono">{formatNaira(rate)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Preem fee (20%)</span>
            <span className="font-mono">{formatNaira(artistTotalKobo(rate) - rate)}</span>
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2 font-bold">
            <span>You pay</span>
            <span className="font-mono">{formatNaira(artistTotalKobo(rate))}</span>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Preem pays {curator.name} the full rate once the placement is delivered.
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

          {formError && <p className="text-xs text-red-400">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={onClose} className="!px-4 !py-2 text-xs">
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="!px-4 !py-2 text-xs">
              {submitting ? "Booking…" : `Continue to pay ${formatNaira(artistTotalKobo(rate))}`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
