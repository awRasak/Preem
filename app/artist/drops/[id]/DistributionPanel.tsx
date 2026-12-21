"use client";

import { useState } from "react";
import { validateRightsHolderName } from "@/lib/distribution/rights-holder";
import { rejectionGuide } from "@/lib/distribution/rejection-help";
import type { ChecklistItem } from "@/lib/distribution/checklist";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Loader";
import { formatNaira } from "@/lib/format";
import { launchPayment } from "@/lib/payment-popup";
import { DistributionProgress } from "./DistributionProgress";
import type { DistributionEligibility } from "@/lib/distribution/unlock";

type Job = {
  id: string;
  status: string;
  external_id: string | null;
  street_date: string | null;
  upc: string | null;
  rejection_reason: string | null;
  last_error: string | null;
  submitted_at: string | null;
  live_at: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  not_submitted: "Not set up",
  scheduled: "Scheduled",
  submitted: "In review",
  live: "Live on streaming",
  rejected: "Needs fixes",
  failed: "Failed",
};

const POLL_INTERVAL_MS = 2500;
const POLL_MAX_ATTEMPTS = 48; // ~2 minutes for the gateway webhook to land

// Per-drop distribution: push to streaming via the provider with the DSP
// street date. Gated by the earn-it-or-pay-it unlock: locked drops show a
// sales progress meter plus a one-time fee button; the gateway webhook marks
// the unlock paid and this panel polls until it lands, then auto-submits.
export function DistributionPanel({
  dropId,
  dropTitle,
  windowEnd,
  isExclusive,
  initialEligibility,
  initialJob,
  initialRightsHolderName,
  previouslyReleased: previouslyReleasedProp,
  originalReleaseDate: originalReleaseDateProp,
  checklist,
}: {
  dropId: string;
  dropTitle: string;
  windowEnd: string | null;
  isExclusive: boolean;
  initialEligibility: DistributionEligibility;
  initialJob: Job | null;
  initialRightsHolderName: string | null;
  previouslyReleased: boolean;
  originalReleaseDate: string | null;
  checklist: { items: ChecklistItem[]; ready: boolean } | null;
}) {
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(initialJob);
  const [eligibility, setEligibility] = useState<DistributionEligibility>(initialEligibility);
  const [streetDate, setStreetDate] = useState(
    initialJob?.street_date ?? (windowEnd ? windowEnd.slice(0, 10) : new Date().toISOString().slice(0, 10)),
  );
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(
    initialJob?.status === "rejected" || initialJob?.status === "failed",
  );
  const helpRef = useDialogA11y({ open: helpOpen, onClose: () => setHelpOpen(false) });
  const [rightsHolderName, setRightsHolderName] = useState(initialRightsHolderName ?? "");
  const [savingName, setSavingName] = useState(false);
  const [savedRightsHolderName, setSavedRightsHolderName] = useState(initialRightsHolderName ?? "");
  const [previouslyReleased, setPreviouslyReleased] = useState(previouslyReleasedProp ?? false);
  const [originalReleaseDate, setOriginalReleaseDate] = useState(originalReleaseDateProp ?? "");
  const [editingName, setEditingName] = useState(false);

  const actionable =
    !job || job.status === "not_submitted" || job.status === "failed" || job.status === "rejected";
  const locked = actionable && !eligibility.unlocked;

  async function saveRightsHolderName(): Promise<boolean> {
    const checked = validateRightsHolderName(rightsHolderName);
    if (!checked.ok) {
      setError(checked.error);
      return false;
    }
    if (checked.value === savedRightsHolderName) return true;
    const res = await fetch("/api/artist/rights-holder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rightsHolderName: checked.value }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error ?? "Could not save your legal name.");
      return false;
    }
    setRightsHolderName(checked.value);
    setSavedRightsHolderName(checked.value);
    router.refresh();
    return true;
  }

  async function handleDistribute() {
    setError(null);
    setWarning(null);
    if (!(await saveRightsHolderName())) return;
    setLoading(true);
    const res = await fetch(`/api/artist/drops/${dropId}/distribute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        streetDate,
        previouslyReleased,
        originalReleaseDate: previouslyReleased ? originalReleaseDate : null,
      }),
    });
    const body = await res.json().catch(() => null);
    setLoading(false);
    if (!res.ok) {
      // Race safety: if the gate still reports locked (stale client state),
      // swap the UI back to the meter instead of a bare error.
      if (body?.code === "locked" && body?.locked) setEligibility(body.locked);
      setError(body?.error ?? "Could not start distribution.");
      return;
    }
    if (body?.warning) setWarning(body.warning);
    if (body?.job) {
      setJob(body.job);
      if (body.job.status === "rejected" || body.job.status === "failed") setHelpOpen(true);
    }
    router.refresh();
  }

  // The gateway webhook is what flips the unlock row to 'paid' -- poll our
  // own status endpoint (not the other session's verify routes) until it
  // lands, then fire the submission the artist just paid for.
  async function waitForUnlock(): Promise<boolean> {
    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      const res = await fetch(`/api/artist/drops/${dropId}/distribution-status`).catch(() => null);
      const body = res?.ok ? await res.json().catch(() => null) : null;
      if (body?.eligibility?.unlocked) {
        setEligibility(body.eligibility);
        return true;
      }
    }
    return false;
  }

  async function handleUnlock() {
    setError(null);
    setWarning(null);
    if (!(await saveRightsHolderName())) return;
    setPaying(true);
    const res = await fetch(`/api/artist/drops/${dropId}/distribution-unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (!res?.ok || !body) {
      setError(body?.error ?? "Could not start checkout.");
      setPaying(false);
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
          setPaying(false);
          setConfirming(true);
          const unlocked = await waitForUnlock();
          setConfirming(false);
          if (!unlocked) {
            setError(
              "Payment received — confirmation is taking longer than usual. It unlocks automatically; refresh this page in a minute.",
            );
            return;
          }
          // Eligibility state is now current (set inside waitForUnlock) --
          // submit the release the artist just paid for.
          await handleDistribute();
        },
        onCancel: () => setPaying(false),
        onError: (message) => {
          setError(message);
          setPaying(false);
        },
      },
    );
    // Popup still open counts as in-flight (guard belongs to its callbacks).
  }

  const progressPct =
    eligibility.thresholdKobo > 0
      ? Math.min(100, Math.round((eligibility.salesKobo / eligibility.thresholdKobo) * 100))
      : 0;

  return (
    <div className="mb-8 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Streaming distribution</h2>
        <span className="text-xs font-bold text-muted">
          {locked ? "Locked" : (STATUS_LABEL[job?.status ?? "not_submitted"] ?? job?.status)}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {job?.status === "live"
          ? `Live on streaming${job.upc ? ` · UPC ${job.upc}` : ""}.`
          : job?.status === "submitted" || job?.status === "scheduled"
            ? `Processing — we've sent your release to the stores and are tracking its review. Status updates here automatically.`
            : `Push "${dropTitle}" to Spotify, Apple Music, Boomplay and more. Street date defaults to your window end.`}
      </p>

      {(job?.status === "submitted" || job?.status === "scheduled" || job?.status === "live") && (
        <DistributionProgress
          status={job.status}
          streetDate={job.street_date}
          submittedAt={job.submitted_at}
          liveAt={job.live_at}
        />
      )}

      {(job?.status === "rejected" || job?.status === "failed") && (
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="mt-2 text-xs font-bold text-accent underline underline-offset-2"
        >
          How to fix this
        </button>
      )}
      {error && <p className="mt-2 text-xs text-[#ff4d6d]">{error}</p>}
      {warning && <p className="mt-2 text-xs text-[#ffd166]">{warning}</p>}

      {locked && (
        <div className="mt-3 rounded-lg border border-line bg-surface p-3.5">
          <p className="text-xs text-muted">
            Distribution is covered by your drop&apos;s sales — or unlock it now
            with a one-time fee.{" "}
            <span className="text-paper/90">
              Sell {formatNaira(eligibility.thresholdKobo)} for a free unlock.
            </span>
          </p>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${Math.max(progressPct, 2)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="text-muted">
              {formatNaira(eligibility.salesKobo)} in sales
            </span>
            <span className="text-muted">{formatNaira(eligibility.thresholdKobo)}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              onClick={handleUnlock}
              disabled={paying || confirming || (checklist !== null && !checklist.ready)}
            >
              {confirming ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner size="xs" tone="current" /> Confirming payment…
                </span>
              ) : paying ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner size="xs" tone="current" /> Waiting for payment…
                </span>
              ) : (
                `Unlock now — ${formatNaira(eligibility.priceKobo)}`
              )}
            </Button>
            <span className="text-[11px] text-muted">
              One-time fee for {eligibility.trackCount} track
              {eligibility.trackCount > 1 ? "s" : ""}.
            </span>
          </div>
        </div>
      )}

      {actionable && checklist && (
        <div className="mt-3 rounded-lg border border-line bg-surface p-3.5">
          <p className="mb-2 text-xs font-bold">
            {checklist.ready
              ? "Ready to send to streaming"
              : `Fix ${checklist.items.filter((i) => !i.ok).length} item${checklist.items.filter((i) => !i.ok).length === 1 ? "" : "s"} before you can send`}
          </p>
          <ul className="space-y-2">
            {checklist.items.map((item) => (
              <li key={item.key} className="flex items-start gap-2 text-xs">
                <span
                  aria-hidden
                  className={`mt-0.5 inline-flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    item.ok ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"
                  }`}
                >
                  {item.ok ? "✓" : "✕"}
                </span>
                <span className="min-w-0">
                  <span className={item.ok ? "text-paper" : "font-bold text-paper"}>{item.label}</span>
                  {item.messages.map((m) => (
                    <span key={m} className="mt-0.5 block text-[11px] text-[#ff8a9b]">
                      {m}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {actionable && savedRightsHolderName && !editingName && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate text-muted">
            Legal name for streaming credits: <span className="text-paper">{savedRightsHolderName}</span>
          </span>
          <button
            type="button"
            onClick={() => setEditingName(true)}
            className="flex-shrink-0 font-bold text-accent underline underline-offset-2"
          >
            Edit
          </button>
        </div>
      )}

      {actionable && (!savedRightsHolderName || editingName) && (
        <div className="mt-3 rounded-lg border border-line bg-surface p-3.5">
          <label className="flex items-start gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={previouslyReleased}
              onChange={(e) => setPreviouslyReleased(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input-border bg-surface text-accent"
            />
            <span>This release was previously distributed elsewhere (re-release).</span>
          </label>
          {previouslyReleased && (
            <label className="mt-2 block">
              <span className="mb-1 block text-[11px] font-bold text-muted">
                Original release date
              </span>
              <input
                type="date"
                value={originalReleaseDate}
                onChange={(e) => setOriginalReleaseDate(e.target.value)}
                className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
              />
            </label>
          )}
          <label className="mt-3 block">
            <span className="mb-1 block text-[11px] font-bold text-muted">
              Your full legal name (for streaming credits)
            </span>
            <input
              type="text"
              value={rightsHolderName}
              onChange={(e) => setRightsHolderName(e.target.value)}
              placeholder="e.g. Adaeze Okafor"
              maxLength={100}
              className="w-full rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper placeholder:text-muted focus:border-accent"
            />
          </label>
          <div className="mt-2 flex items-center gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                setError(null);
                setSavingName(true);
                const saved = await saveRightsHolderName();
                setSavingName(false);
                if (saved) setEditingName(false);
              }}
              disabled={savingName || !rightsHolderName.trim()}
              className="!px-3 !py-1.5 text-xs"
            >
              {savingName ? "Saving…" : "Save name"}
            </Button>
            {editingName && (
              <button
                type="button"
                onClick={() => {
                  setRightsHolderName(savedRightsHolderName);
                  setEditingName(false);
                }}
                className="text-xs font-bold text-muted underline underline-offset-2"
              >
                Cancel
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-muted">
            Shown as the © and ℗ line on Spotify, Apple Music and other platforms. Use your name as it appears on your ID, or your registered label name.
          </p>
        </div>
      )}

      {actionable && !locked && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold text-muted">
              Street date{isExclusive ? " (required -- exclusives have no window)" : ""}
            </span>
            <input
              type="date"
              value={streetDate}
              onChange={(e) => setStreetDate(e.target.value)}
              className="rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-base text-paper focus:border-accent"
            />
          </label>
          <Button onClick={handleDistribute} disabled={loading || (checklist !== null && !checklist.ready)}>
            {loading ? (
              <span className="inline-flex items-center gap-2">
                <Spinner size="xs" tone="current" /> Submitting…
              </span>
            ) : job
              ? "Retry distribution"
              : "Distribute"
            }
          </Button>
        </div>
      )}

      {helpOpen && (job?.status === "rejected" || job?.status === "failed") && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setHelpOpen(false)}
        >
          <div
            ref={helpRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="distribution-help-title"
            className="w-full max-w-md rounded-xl border border-line-strong bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="distribution-help-title" className="text-base font-bold">
              {rejectionGuide(job.rejection_reason ?? job.last_error).title}
            </h3>
            <p className="mt-1 text-xs text-muted">
              {job.status === "rejected"
                ? `Streaming providers reviewed "${dropTitle}" and sent it back. Fix the points below, then retry. Your release is updated in place, not duplicated.`
                : `Sending "${dropTitle}" failed before it reached the stores. Fix the points below, then retry.`}
            </p>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-paper">
              {rejectionGuide(job.rejection_reason ?? job.last_error).steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {job.rejection_reason && (
              <p className="mt-4 rounded-lg bg-surface-2 p-2.5 text-[11px] text-muted">
                Provider note: {job.rejection_reason}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button onClick={() => setHelpOpen(false)} className="!px-4 !py-2 text-xs">
                Got it
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-3 border-t border-line pt-3">
        <Link
          href="/artist/distribution"
          className="text-xs font-bold text-accent underline underline-offset-2"
        >
          Release details & streaming royalties →
        </Link>
      </div>
    </div>
  );
}
