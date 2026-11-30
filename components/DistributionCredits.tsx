"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatNaira } from "@/lib/format";
import type { DistributionCreditBalance } from "@/lib/distribution/credits";

const KIND_LABEL: Record<string, string> = {
  reserve: "Reserved",
  purchase: "Credits bought",
  spend: "Submitted",
  release: "Released",
  adjustment: "Adjusted",
};

export function DistributionCredits({
  balance,
  ngnPerUsd,
}: {
  balance: DistributionCreditBalance;
  ngnPerUsd: number;
}) {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [amountNaira, setAmountNaira] = useState("");
  const [credits, setCredits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const costPerCreditKobo = Math.round(ngnPerUsd * 0.5 * 100);
  const unboughtCredits = Math.max(
    0,
    Math.floor(balance.cashAvailableKobo / Math.max(costPerCreditKobo, 1)),
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/distribution-credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference,
          amountNaira: Number(amountNaira),
          credits: Number(credits),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Could not record purchase.");
      setReference("");
      setAmountNaira("");
      setCredits("");
      setMessage("Purchase recorded.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record purchase.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 space-y-5 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Distribution reserve</h2>
          <p className="mt-1 max-w-xl text-xs text-muted">
            Paid unlocks and sales-qualified drops set aside their Tunearo cost here. Tunearo
            doesn&apos;t let Preem buy credits through its API, so credit top-ups are still done on
            the Tunearo dashboard and recorded below.
          </p>
        </div>
        <a
          href="https://dashboard.tunearo.com/api-plans"
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-line px-3 py-2 text-xs font-semibold hover:bg-surface-2"
        >
          Open Tunearo billing ↗
        </a>
      </div>

      {!balance.available ? (
        <p className="rounded-lg bg-accent/10 p-3 text-sm text-accent">
          Ledger unavailable ({balance.error}). Apply migration 0047_distribution_credits.sql.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-surface-2 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-muted">
                Cash reserved
              </div>
              <div className="mt-1 font-mono text-lg font-bold">
                {formatNaira(balance.cashAvailableKobo)}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                ≈ {unboughtCredits} Tunearo credit{unboughtCredits === 1 ? "" : "s"} unbought
              </div>
            </div>
            <div className="rounded-xl bg-surface-2 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-muted">
                Credits available
              </div>
              <div
                className={`mt-1 font-mono text-lg font-bold ${
                  balance.creditsAvailable < 0 ? "text-accent" : ""
                }`}
              >
                {balance.creditsAvailable}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                {balance.creditsPurchased} bought · {balance.creditsSpent} submitted
              </div>
            </div>
            <div className="rounded-xl bg-surface-2 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-muted">
                Spent on credits
              </div>
              <div className="mt-1 font-mono text-lg font-bold">
                {formatNaira(balance.cashSpentKobo)}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                of {formatNaira(balance.cashReservedKobo)} reserved
              </div>
            </div>
          </div>

          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1.3fr_1fr_0.7fr_auto]">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase text-muted">
                Tunearo reference
              </span>
              <input
                required
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="payment or top-up reference"
                className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase text-muted">
                Amount paid (₦)
              </span>
              <input
                required
                type="number"
                min="0"
                step="1"
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value)}
                placeholder="10000"
                className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase text-muted">
                Credits
              </span>
              <input
                required
                type="number"
                min="1"
                step="1"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                placeholder="20"
                className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm"
              />
            </label>
            <button
              disabled={busy}
              className="h-10 self-end rounded-lg bg-accent px-4 text-sm font-bold text-paper disabled:opacity-50"
            >
              {busy ? "Saving…" : "Record"}
            </button>
          </form>
          {error && <p className="text-sm text-accent">{error}</p>}
          {message && <p className="text-sm text-muted">{message}</p>}

          {balance.entries.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2 text-[10px] uppercase text-muted">
                  <tr>
                    <th className="px-3 py-2">When</th>
                    <th className="px-3 py-2">Entry</th>
                    <th className="px-3 py-2 text-right">Cash</th>
                    <th className="px-3 py-2 text-right">Credits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {balance.entries.slice(0, 8).map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-3 py-2 text-muted">
                        {new Date(entry.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-semibold">{KIND_LABEL[entry.kind] ?? entry.kind}</span>
                        {entry.note && <span className="ml-2 text-muted">{entry.note}</span>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {entry.cash_kobo ? formatNaira(entry.cash_kobo) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {entry.credits || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
