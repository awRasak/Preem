"use client";

import { useMemo, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";

type ReconcileMissing = { reference: string; amount: number; paidAt: string; email?: string };
type ReconcilePending = { reference: string; table: string; status: string; amount: number; paidAt: string };
type ReconcileResult = {
  window: { from: string; to: string };
  summary: {
    totalPaystack: number;
    preem: number;
    nonPreem: number;
    captured: number;
    missing: number;
    pending: number;
    totalCollected: number;
    nonPreemTotal: number;
  };
  missing: ReconcileMissing[];
  pending: ReconcilePending[];
};
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { formatNaira } from "@/lib/format";

export type Transaction = {
  type: "purchase" | "ticket" | "gift" | "merch" | "unlock";
  fanEmail: string;
  title: string;
  amountKobo: number;
  status: string;
  ref: string;
  createdAt: string;
};

const PAGE_SIZE = 20;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

function duplicateKey(t: Transaction) {
  return `${t.fanEmail.toLowerCase()}|${t.title.toLowerCase()}|${t.amountKobo}`;
}

function isStale(t: Transaction, now: number) {
  const created = new Date(t.createdAt).getTime();
  return Number.isFinite(created) && now - created > STALE_AFTER_MS;
}

export function TransactionsTable({ transactions }: { transactions: Transaction[] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<ReconcileResult | null>(null);
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState<{
    scanned: number;
    verifiedPaid: number;
    marked: number;
    shortPaid: number;
    errors: number;
    details: string[];
  } | null>(null);

  async function handleSweep() {
    setSweeping(true);
    setReconcileError(null);
    try {
      const res = await fetch("/api/admin/reconcile-monipay", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Sweep failed");
      setSweepResult(body);
    } catch (e) {
      setReconcileError(e instanceof Error ? e.message : "Sweep failed");
    } finally {
      setSweeping(false);
    }
  }

  async function handleReconcile() {
    setReconciling(true);
    setReconcileError(null);
    try {
      const res = await fetch("/api/admin/reconcile");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Reconciliation failed");
      setReconcileResult(body);
    } catch (e) {
      setReconcileError(e instanceof Error ? e.message : "Reconciliation failed");
    } finally {
      setReconciling(false);
    }
  }

  // Pendings the admin usually doesn't need: abandoned retries (same fan +
  // drop + amount already succeeded) and checkouts stale over 24h. Success
  // history is never hidden.
  // Snapshot "now" once per mount -- staleness is judged against page load,
  // not each re-render.
  const [now] = useState(() => Date.now());
  const hiddenRefs = useMemo(() => {
    const succeeded = new Set(
      transactions.filter((t) => t.status === "success").map(duplicateKey),
    );
    const hidden = new Set<string>();
    for (const t of transactions) {
      if (t.status !== "pending") continue;
      if (succeeded.has(duplicateKey(t)) || isStale(t, now)) {
        hidden.add(t.ref);
      }
    }
    return hidden;
  }, [transactions, now]);

  const visible = useMemo(
    () =>
      showHidden
        ? transactions
        : transactions.filter((t) => !hiddenRefs.has(t.ref)),
    [transactions, hiddenRefs, showHidden],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visible;
    return visible.filter(
      (t) =>
        t.fanEmail.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.ref.toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q),
    );
  }, [visible, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page_ = Math.min(page, totalPages);
  const pageItems = filtered.slice((page_ - 1) * PAGE_SIZE, page_ * PAGE_SIZE);

  function handleQueryChange(value: string) {
    setQuery(value);
    setPage(1);
  }

  async function handleCopyRef(ref: string) {
    try {
      await navigator.clipboard.writeText(ref);
    } catch {
      // Clipboard unavailable (permissions) -- still show feedback; the
      // full ref remains searchable above and visible via the title tooltip.
    }
    setCopiedRef(ref);
    setTimeout(() => {
      setCopiedRef((current) => (current === ref ? null : current));
    }, 1500);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleReconcile}
          disabled={reconciling}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-paper transition-colors hover:border-line-strong disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${reconciling ? "animate-spin" : ""}`} />
          {reconciling ? "Reconciling…" : "Reconcile Paystack (last 30d)"}
        </button>
        <button
          type="button"
          onClick={handleSweep}
          disabled={sweeping}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-paper transition-colors hover:border-line-strong disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${sweeping ? "animate-spin" : ""}`} />
          {sweeping ? "Sweeping…" : "Recover paid Monipay rows"}
        </button>
        {reconcileError && <span className="text-xs text-[#ff6b6b]">{reconcileError}</span>}
      </div>

      {reconcileResult && (
        <div className="mb-4 rounded-lg border border-line bg-surface-2 p-3 text-xs">
          <p className="mb-2 font-bold text-paper">
            Paystack {reconcileResult.window.from.slice(0, 10)} → {reconcileResult.window.to.slice(0, 10)}:{" "}
            {reconcileResult.summary.totalPaystack} txs · {reconcileResult.summary.preem} Preem ·{" "}
            {reconcileResult.summary.nonPreem} Motoka/other · ₦{reconcileResult.summary.totalCollected.toFixed(2)} collected
          </p>
          <p className="mb-2 text-muted">
            Captured: {reconcileResult.summary.captured} · Missing (money in bank, no Preem row):{" "}
            {reconcileResult.summary.missing} · Pending in DB: {reconcileResult.summary.pending} · Motoka/other total: ₦
            {reconcileResult.summary.nonPreemTotal.toFixed(2)}
          </p>
          {reconcileResult.missing.length > 0 && (
            <div className="mb-2">
              <p className="font-bold text-[#ff6b6b]">Missing:</p>
              <ul className="ml-4 list-disc">
                {reconcileResult.missing.map((m) => (
                  <li key={m.reference}>
                    {m.reference} · ₦{m.amount.toFixed(2)} · {m.paidAt} · {m.email}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {reconcileResult.pending.length > 0 && (
            <div>
              <p className="font-bold text-[#f5a524]">Pending in DB:</p>
              <ul className="ml-4 list-disc">
                {reconcileResult.pending.map((p) => (
                  <li key={p.reference}>
                    {p.reference} · {p.table}={p.status} · ₦{p.amount.toFixed(2)} · {p.paidAt}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {sweepResult && (
        <div className="mb-4 rounded-lg border border-line bg-surface-2 p-3 text-xs">
          <p className="mb-1 font-bold text-paper">
            Monipay sweep: {sweepResult.scanned} unpaid rows checked · {sweepResult.verifiedPaid} confirmed paid ·{" "}
            {sweepResult.marked} marked · {sweepResult.shortPaid} short-paid · {sweepResult.errors} errors
          </p>
          {sweepResult.details.length > 0 && (
            <ul className="ml-4 max-h-40 list-disc overflow-y-auto text-muted">
              {sweepResult.details.map((d) => <li key={d}>{d}</li>)}
            </ul>
          )}
        </div>
      )}

      <input
        type="text"
        value={query}
        onChange={(e) => handleQueryChange(e.target.value)}
        placeholder="Search by fan, drop, status, or ref"
        className="mb-3 w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-base text-paper placeholder:text-muted focus:border-line-strong focus:outline-none"
      />

      {hiddenRefs.size > 0 && (
        <label className="mb-4 flex cursor-pointer items-center gap-2.5 text-xs text-muted">
          <input
            type="checkbox"
            checked={showHidden}
            onChange={(e) => {
              setShowHidden(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 shrink-0 accent-accent"
          />
          Show {hiddenRefs.size} hidden — duplicates of paid orders and pendings over 24h old
        </label>
      )}

      {pageItems.length === 0 ? (
        <p className="text-sm text-muted">No matching transactions.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="border-b-2 border-line-strong text-left text-[10.5px] uppercase text-muted">
              <th className="pb-2 pr-4 font-bold">Type</th>
              <th className="pb-2 pr-4 font-bold">Fan</th>
              <th className="pb-2 pr-4 font-bold">Title</th>
              <th className="pb-2 pr-4 font-bold">Amount</th>
              <th className="pb-2 pr-4 font-bold">Status</th>
              <th className="pb-2 pr-4 font-bold">Ref</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((t, i) => (
              <tr
                key={t.ref || i}
                className={`border-b border-line text-sm last:border-none ${
                  showHidden && hiddenRefs.has(t.ref) ? "opacity-50" : ""
                }`}
              >
                <td className="py-2.5 pr-4 text-xs uppercase text-muted">{t.type}</td>
                <td className="max-w-52 truncate py-2.5 pr-4 text-muted" title={t.fanEmail}>{t.fanEmail}</td>
                <td className="max-w-36 truncate whitespace-nowrap py-2.5 pr-4" title={t.title}>{t.title}</td>
                <td className="whitespace-nowrap py-2.5 pr-4 font-mono">{formatNaira(t.amountKobo)}</td>
                <td className="py-2.5 pr-4">
                  <Badge
                    status={t.status === "success" ? "live" : t.status === "pending" ? "pending" : "closed"}
                  >
                    {t.status}
                  </Badge>
                </td>
                <td className="py-2.5">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-mono text-xs text-muted" title={t.ref}>
                      {t.ref.length > 14
                        ? `${t.ref.slice(0, 14)}…`
                        : t.ref}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyRef(t.ref)}
                      aria-label={`Copy reference ${t.ref}`}
                      title="Copy full reference"
                      className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-paper"
                    >
                      {copiedRef === t.ref ? (
                        <Check className="h-3.5 w-3.5 text-[#34d399]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-4">
          <span className="text-xs text-muted">
            Page {page_} of {totalPages} · {filtered.length} result{filtered.length === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="!px-4 !py-1.5 text-xs"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page_ === 1}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              className="!px-4 !py-1.5 text-xs"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page_ === totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
