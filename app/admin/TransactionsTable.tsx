"use client";

import { useMemo, useState } from "react";
import { Check, Copy, RefreshCw, Search, ShieldCheck, Wallet } from "lucide-react";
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

const TYPE_META: Record<Transaction["type"], { label: string; className: string }> = {
  purchase: { label: "Sale", className: "bg-[#4a9eff]/12 text-[#8fc4ff]" },
  ticket: { label: "Ticket", className: "bg-[#a855f7]/12 text-[#c9a0ff]" },
  gift: { label: "Tip", className: "bg-[#ff6fa8]/12 text-[#ffa8cb]" },
  merch: { label: "Merch", className: "bg-[#ffb347]/12 text-[#ffcd80]" },
  unlock: { label: "Unlock", className: "bg-[#34d399]/12 text-[#7ee7bd]" },
};

function statusMeta(status: string) {
  if (status === "success" || status === "paid") {
    return { label: "Paid", dot: "bg-[#34d399]", text: "text-[#7ee7bd]" };
  }
  if (status === "pending") {
    return { label: "Pending", dot: "bg-[#f5a524]", text: "text-[#f5c46e]" };
  }
  return { label: "Failed", dot: "bg-[#ff6b6b]", text: "text-[#ff9a9a]" };
}

function duplicateKey(t: Transaction) {
  return `${t.fanEmail.toLowerCase()}|${t.title.toLowerCase()}|${t.amountKobo}`;
}

function isStale(t: Transaction, now: number) {
  const created = new Date(t.createdAt).getTime();
  return Number.isFinite(created) && now - created > STALE_AFTER_MS;
}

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
type SweepResult = {
  scanned: number;
  verifiedPaid: number;
  marked: number;
  shortPaid: number;
  errors: number;
  details: string[];
};

const inputClass =
  "w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm text-paper placeholder:text-muted focus:border-line-strong focus:outline-none";

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2/60 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-0.5 font-mono text-sm font-bold ${tone ?? "text-paper"}`}>{value}</p>
    </div>
  );
}

export function TransactionsTable({ transactions }: { transactions: Transaction[] }) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<Transaction["type"] | "all">("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);

  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<ReconcileResult | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState<SweepResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [now] = useState(() => Date.now());

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: transactions.length };
    for (const t of transactions) counts[t.type] = (counts[t.type] ?? 0) + 1;
    return counts;
  }, [transactions]);

  const hiddenRefs = useMemo(() => {
    const succeeded = new Set(
      transactions.filter((t) => t.status === "success" || t.status === "paid").map(duplicateKey),
    );
    const hidden = new Set<string>();
    for (const t of transactions) {
      if (t.status !== "pending") continue;
      if (succeeded.has(duplicateKey(t)) || isStale(t, now)) hidden.add(t.ref);
    }
    return hidden;
  }, [transactions, now]);

  const visible = useMemo(
    () => (showHidden ? transactions : transactions.filter((t) => !hiddenRefs.has(t.ref))),
    [transactions, hiddenRefs, showHidden],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visible.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (statusFilter === "paid" && t.status !== "success" && t.status !== "paid") return false;
      if (statusFilter === "pending" && t.status !== "pending") return false;
      if (statusFilter === "failed" && t.status !== "failed") return false;
      if (!q) return true;
      return (
        t.fanEmail.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.ref.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q)
      );
    });
  }, [visible, query, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page_ = Math.min(page, totalPages);
  const pageItems = filtered.slice((page_ - 1) * PAGE_SIZE, page_ * PAGE_SIZE);

  function resetPage() { setPage(1); }

  async function handleReconcile() {
    setReconciling(true);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/reconcile");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Reconciliation failed");
      setReconcileResult(body);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Reconciliation failed");
    } finally {
      setReconciling(false);
    }
  }

  async function handleSweep() {
    setSweeping(true);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/reconcile-monipay", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Sweep failed");
      setSweepResult(body);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Sweep failed");
    } finally {
      setSweeping(false);
    }
  }

  async function handleCopyRef(ref: string) {
    try { await navigator.clipboard.writeText(ref); } catch { /* no clipboard permission */ }
    setCopiedRef(ref);
    setTimeout(() => setCopiedRef((current) => (current === ref ? null : current)), 1500);
  }

  return (
    <div className="space-y-6">
      {/* Ledger ---------------------------------------------------------- */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => { setQuery(e.target.value); resetPage(); }}
              placeholder="Search customer, item or reference"
              className={`${inputClass} pl-9`}
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="status-filter" className="text-[11px] font-bold uppercase tracking-wide text-muted">Status</label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); resetPage(); }}
              className={`${inputClass} w-auto py-1.5`}
            >
              <option value="all">All</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
          {(["all", "purchase", "gift", "ticket", "merch", "unlock"] as const).map((type) => {
            const active = typeFilter === type;
            const label = type === "all" ? "All activity" : TYPE_META[type].label;
            return (
              <button
                key={type}
                type="button"
                onClick={() => { setTypeFilter(type); resetPage(); }}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? "bg-paper text-surface"
                    : "bg-surface-2 text-muted hover:text-paper"
                }`}
              >
                {label} <span className={active ? "opacity-60" : "opacity-70"}>{typeCounts[type] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {hiddenRefs.size > 0 && (
          <label className="flex cursor-pointer items-center gap-2 border-b border-line px-4 py-2 text-[11px] text-muted hover:text-paper">
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(e) => { setShowHidden(e.target.checked); resetPage(); }}
              className="h-3.5 w-3.5 accent-accent"
            />
            Show {hiddenRefs.size} suppressed pending rows (duplicates of paid orders or older than 24h)
          </label>
        )}

        {pageItems.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-muted">No transactions match these filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px]">
              <thead>
                <tr className="border-b border-line text-left text-[10px] font-bold uppercase tracking-wider text-muted">
                  <th className="px-4 py-3">Type</th>
                  <th className="px-3 py-3">Item</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((t, i) => {
                  const type = TYPE_META[t.type];
                  const status = statusMeta(t.status);
                  const dimmed = showHidden && hiddenRefs.has(t.ref);
                  return (
                    <tr
                      key={`${t.ref || i}-${i}`}
                      className={`border-b border-line/70 text-sm transition-colors last:border-none hover:bg-surface-2/50 ${dimmed ? "opacity-50" : ""}`}
                    >
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${type.className}`}>
                          {type.label}
                        </span>
                      </td>
                      <td className="max-w-44 truncate px-3 py-3 font-medium text-paper" title={t.title}>{t.title}</td>
                      <td className="max-w-52 truncate px-3 py-3 text-muted" title={t.fanEmail}>{t.fanEmail}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-medium">{formatNaira(t.amountKobo)}</td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${status.text}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                          {status.label}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1">
                          <span className="max-w-28 truncate font-mono text-[11px] text-muted" title={t.ref}>{t.ref}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyRef(t.ref)}
                            aria-label={`Copy reference ${t.ref}`}
                            title="Copy full reference"
                            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded text-muted transition-colors hover:bg-surface-2 hover:text-paper"
                          >
                            {copiedRef === t.ref ? <Check className="h-3 w-3 text-[#34d399]" /> : <Copy className="h-3 w-3" />}
                          </button>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-muted" title={t.createdAt}>
                        {new Date(t.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}
                        <span className="ml-1.5 opacity-70">
                          {new Date(t.createdAt).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <span className="text-xs text-muted">
            {filtered.length === 0 ? "0 results" : `${(page_ - 1) * PAGE_SIZE + 1}–${Math.min(page_ * PAGE_SIZE, filtered.length)} of ${filtered.length}`}
          </span>
          {totalPages > 1 && (
            <div className="flex gap-2">
              <Button variant="outline" className="!px-3 !py-1 text-xs" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page_ === 1}>Previous</Button>
              <Button variant="outline" className="!px-3 !py-1 text-xs" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page_ === totalPages}>Next</Button>
            </div>
          )}
        </div>
      </section>

      {/* Reconciliation -------------------------------------------------- */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-light" />
          <h2 className="text-sm font-bold text-paper">Reconciliation</h2>
        </div>
        {actionError && (
          <p className="mb-3 rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ff9a9a]">{actionError}</p>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-bold text-paper">Paystack audit</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  Find successful charges Preem never recorded, and Motoka charges sharing this account.
                </p>
              </div>
              <Button variant="outline" className="!px-3 !py-1.5 !text-xs" onClick={handleReconcile} disabled={reconciling}>
                <RefreshCw className={`mr-1.5 h-3 w-3 ${reconciling ? "animate-spin" : ""}`} />
                {reconciling ? "Running" : "Run audit"}
              </Button>
            </div>
            {reconcileResult ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <MiniStat label="Preem" value={String(reconcileResult.summary.preem)} />
                  <MiniStat label="Captured" value={String(reconcileResult.summary.captured)} tone="text-[#7ee7bd]" />
                  <MiniStat label="Missing" value={String(reconcileResult.summary.missing)} tone={reconcileResult.summary.missing ? "text-[#ff9a9a]" : undefined} />
                  <MiniStat label="Other" value={String(reconcileResult.summary.nonPreem)} />
                </div>
                <p className="text-[11px] text-muted">
                  Window {reconcileResult.window.from.slice(0, 10)} → {reconcileResult.window.to.slice(0, 10)} ·{" "}
                  ₦{reconcileResult.summary.totalCollected.toFixed(2)} collected ·{" "}
                  ₦{reconcileResult.summary.nonPreemTotal.toFixed(2)} from other products.
                </p>
                {reconcileResult.missing.length > 0 && (
                  <ExceptionList title="Missing from Preem" rows={reconcileResult.missing.map((m) => ({
                    label: m.reference,
                    detail: `${m.email ?? "unknown"} · ${m.paidAt}`,
                    amount: m.amount,
                  }))} />
                )}
                {reconcileResult.pending.length > 0 && (
                  <ExceptionList title="Still pending" rows={reconcileResult.pending.map((p) => ({
                    label: p.reference,
                    detail: `${p.table} · ${p.status}`,
                    amount: p.amount,
                  }))} />
                )}
              </div>
            ) : (
              <p className="text-[11px] text-muted">No audit run yet.</p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-bold text-paper">Monipay recovery</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  Re-verify unpaid rows — including retired references — and mark the ones already paid.
                </p>
              </div>
              <Button variant="outline" className="!px-3 !py-1.5 !text-xs" onClick={handleSweep} disabled={sweeping}>
                <Wallet className={`mr-1.5 h-3 w-3 ${sweeping ? "animate-spin" : ""}`} />
                {sweeping ? "Running" : "Run sweep"}
              </Button>
            </div>
            {sweepResult ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <MiniStat label="Checked" value={String(sweepResult.scanned)} />
                  <MiniStat label="Paid" value={String(sweepResult.verifiedPaid)} tone="text-[#7ee7bd]" />
                  <MiniStat label="Marked" value={String(sweepResult.marked)} tone="text-[#7ee7bd]" />
                  <MiniStat label="Errors" value={String(sweepResult.errors)} tone={sweepResult.errors ? "text-[#ff9a9a]" : undefined} />
                </div>
                {sweepResult.details.length > 0 && (
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-line bg-surface-2/50 px-3 py-2">
                    <ul className="space-y-1">
                      {sweepResult.details.map((d) => (
                        <li key={d} className="font-mono text-[11px] text-muted">{d}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-muted">No sweep run yet. Runs automatically daily at 05:30 UTC.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function ExceptionList({ title, rows }: { title: string; rows: { label: string; detail: string; amount: number }[] }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#ff9a9a]">{title}</p>
      <div className="max-h-40 overflow-y-auto rounded-lg border border-line bg-surface-2/50">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 last:border-none">
            <div className="min-w-0">
              <p className="truncate font-mono text-[11px] text-paper">{r.label}</p>
              <p className="truncate text-[10px] text-muted">{r.detail}</p>
            </div>
            <span className="whitespace-nowrap font-mono text-xs text-paper">₦{r.amount.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
