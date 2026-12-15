"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";

async function send(url: string, method: string, body: unknown): Promise<string | null> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return res.ok ? null : (data?.error ?? "Something went wrong.");
}

// Approve / reject a curator application.
export function DecideCurator({ curatorId }: { curatorId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(status: "approved" | "rejected") {
    setBusy(true);
    setError(null);
    const err = await send("/api/admin/curators", "PATCH", { curatorId, status });
    setBusy(false);
    if (err) setError(err);
    else router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex gap-2">
        <Button variant="outline" className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={() => decide("approved")}>
          Approve
        </Button>
        <Button variant="outline" className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={() => decide("rejected")}>
          Reject
        </Button>
      </div>
      {error && <span className="text-[11px] text-red-400">{error}</span>}
    </div>
  );
}

// Money actions for a placement, shown only when the next step is allowed.
export function PlacementActions({
  campaignId,
  status,
  paymentStatus,
  payoutStatus,
}: {
  campaignId: string;
  status: string;
  paymentStatus: string;
  payoutStatus: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const err = await send(`/api/admin/curator-campaigns/${campaignId}`, "PATCH", payload);
    setBusy(false);
    if (err) setError(err);
    else router.refresh();
  }

  async function complete() {
    const proof = window.prompt("Placement proof link (optional):") ?? "";
    const streams = window.prompt("Streams delivered (optional, number):") ?? "";
    await run({
      action: "complete",
      placementProofUrl: proof.trim() || null,
      ...(streams.trim() && Number.isFinite(Number(streams)) ? { streamsDelivered: Math.round(Number(streams)) } : {}),
    });
  }

  async function payCurator() {
    const ref = window.prompt("Bank transfer reference for this curator payout:") ?? "";
    if (!ref.trim()) return;
    await run({ action: "pay_curator", payoutReference: ref.trim() });
  }

  async function cancel() {
    if (!window.confirm("Cancel this placement? If the artist has paid, the full amount goes to their wallet.")) return;
    await run({ action: "cancel" });
  }

  const canComplete = status === "active" && paymentStatus === "paid";
  const canPay = payoutStatus === "owed";
  const canCancel =
    (status === "pending" || status === "active") && payoutStatus !== "paid";

  if (!canComplete && !canPay && !canCancel) {
    return <span className="text-[11px] text-muted">—</span>;
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap gap-2">
        {canComplete && (
          <Button variant="outline" className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={complete}>
            Mark complete
          </Button>
        )}
        {canPay && (
          <Button variant="outline" className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={payCurator}>
            Mark curator paid
          </Button>
        )}
        {canCancel && (
          <Button variant="outline" className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={cancel}>
            Cancel
          </Button>
        )}
      </div>
      {error && <span className="text-[11px] text-red-400">{error}</span>}
    </div>
  );
}
