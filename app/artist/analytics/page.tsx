import { redirect } from "next/navigation";
import Link from "next/link";
import { TrendingUp, TrendingDown, Wallet, Users, ShoppingBag, PiggyBank } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { ArtistShell } from "@/components/ArtistShell";
import { StatBox } from "@/components/StatBox";
import { Badge } from "@/components/Badge";
import { formatNaira } from "@/lib/format";
import { applyCommission, getPlatformSettings } from "@/lib/platform-settings";
import type { Purchase } from "@/lib/types";

// Revenue buckets are computed in Africa/Lagos (+01:00, no DST) — the market
// this product is built for — not the server's or the fan's local timezone.
const LAGOS_OFFSET_MS = 1 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type RangeId = "7d" | "30d" | "90d" | "all";

const RANGES: { id: RangeId; label: string; days: number | null; heading: string }[] = [
  { id: "7d", label: "7D", days: 7, heading: "Last 7 days" },
  { id: "30d", label: "30D", days: 30, heading: "Last 30 days" },
  { id: "90d", label: "90D", days: 90, heading: "Last 90 days" },
  { id: "all", label: "All time", days: null, heading: "All time" },
];

function parseRange(raw: string | undefined): RangeId {
  return RANGES.some((r) => r.id === raw) ? (raw as RangeId) : "30d";
}

function dayKey(iso: string): string {
  const d = new Date(new Date(iso).getTime() + LAGOS_OFFSET_MS);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

function keyForOffsetDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * DAY_MS + LAGOS_OFFSET_MS);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

// Monday (Lagos) of the week containing `iso`, as YYYY-MM-DD — the bucket
// key for the all-time weekly chart.
function weekKey(iso: string): string {
  const shifted = new Date(iso).getTime() + LAGOS_OFFSET_MS;
  const d = new Date(shifted);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(shifted - dow * DAY_MS);
  const mm = String(monday.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(monday.getUTCDate()).padStart(2, "0");
  return `${monday.getUTCFullYear()}-${mm}-${dd}`;
}

type Bar = { key: string; title: string; revenueKobo: number; isToday: boolean };

export default async function ArtistAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { range: rawRange } = await searchParams;
  const range = parseRange(rawRange);
  const rangeDef = RANGES.find((r) => r.id === range)!;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/artist/login");

  const settings = await getPlatformSettings(supabase);

  const [
    { data: artist },
    { data: successPurchases },
    { data: successMerch },
    { data: payouts },
    { data: drops },
    { data: royaltyEarnings },
  ] = await Promise.all([
    supabase.from("artists").select("*").eq("id", user.id).single(),
    supabase
      .from("purchases")
      .select("drop_id, amount_kobo, purchased_at, fan_phone, drops!inner(artist_id, title)")
      .eq("status", "success")
      .eq("drops.artist_id", user.id),
    supabase
      .from("merch_orders")
      .select("amount_kobo, purchased_at, created_at, fan_phone, merch_items!inner(artist_id)")
      .eq("status", "success")
      .eq("merch_items.artist_id", user.id),
    supabase
      .from("payouts")
      .select("*")
      .eq("artist_id", user.id)
      .order("payout_week", { ascending: false })
      .limit(20),
    supabase
      .from("drops")
      .select("id, title, created_at")
      .eq("artist_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("royalty_earnings")
      .select("amount_kobo, paid_out, created_at, period")
      .eq("artist_id", user.id),
  ]);

  if (!artist) redirect("/artist/login");

  const allPurchases = (successPurchases ?? []) as unknown as (Purchase & {
    drops: { title: string } | { title: string }[] | null;
  })[];
  const dropTitle = new Map<string, string>(
    (drops ?? []).map((d) => [d.id, d.title]),
  );

  const netOf = (amountKobo: number) => applyCommission(amountKobo, settings.dropCommissionBps);
  const merchNetOf = (amountKobo: number) => applyCommission(amountKobo, settings.merchCommissionBps);
  const atOf = (p: Purchase) => p.purchased_at ?? p.created_at;

  // Everything below (except the momentum line) is scoped to the range.
  // eslint-disable-next-line react-hooks/purity -- server-render time defines analytics windows for this request.
  const now = Date.now();
  const cutoff = rangeDef.days === null ? null : now - rangeDef.days * DAY_MS;
  const inRange = (iso: string | null, fallback: string) =>
    cutoff === null || new Date(iso ?? fallback).getTime() >= cutoff;
  const purchases =
    cutoff === null ? allPurchases : allPurchases.filter((p) => new Date(atOf(p)).getTime() >= cutoff);
  const allMerch = ((successMerch ?? []) as unknown as {
    amount_kobo: number;
    purchased_at: string | null;
    created_at: string;
    fan_phone: string;
  }[]);
  const merch = allMerch.filter((m) => inRange(m.purchased_at, m.created_at));

  const totalSales = purchases.length + merch.length;
  const royaltyKobo = (royaltyEarnings ?? []).reduce((sum, r) => sum + (r.amount_kobo ?? 0), 0);
  const revenueKobo =
    purchases.reduce((sum, p) => sum + netOf(p.amount_kobo), 0) +
    merch.reduce((sum, m) => sum + merchNetOf(m.amount_kobo), 0) +
    royaltyKobo;
  const buyers = new Set([
    ...purchases.map((p) => p.fan_phone),
    ...merch.map((m) => m.fan_phone),
  ]).size;
  const avgPerBuyer = buyers > 0 ? Math.round(revenueKobo / buyers) : 0;
  const merchRevenueKobo = merch.reduce((sum, m) => sum + merchNetOf(m.amount_kobo), 0);

  // Revenue chart: daily buckets for bounded ranges, weekly for all-time.
  let bars: Bar[];
  if (rangeDef.days !== null) {
    const revenueByDay = new Map<string, number>();
    for (const p of purchases) {
      const key = dayKey(atOf(p));
      revenueByDay.set(key, (revenueByDay.get(key) ?? 0) + netOf(p.amount_kobo));
    }
    for (const m of merch) {
      const key = dayKey(m.purchased_at ?? m.created_at);
      revenueByDay.set(key, (revenueByDay.get(key) ?? 0) + merchNetOf(m.amount_kobo));
    }
    for (const r of royaltyEarnings ?? []) {
      const key = dayKey(r.created_at);
      revenueByDay.set(key, (revenueByDay.get(key) ?? 0) + (r.amount_kobo ?? 0));
    }
    bars = [];
    for (let i = rangeDef.days - 1; i >= 0; i--) {
      const key = keyForOffsetDaysAgo(i);
      bars.push({
        key,
        title: `${key} · ${formatNaira(revenueByDay.get(key) ?? 0)}`,
        revenueKobo: revenueByDay.get(key) ?? 0,
        isToday: i === 0,
      });
    }
  } else {
    const revenueByWeek = new Map<string, number>();
    for (const p of purchases) {
      const key = weekKey(atOf(p));
      revenueByWeek.set(key, (revenueByWeek.get(key) ?? 0) + netOf(p.amount_kobo));
    }
    for (const m of merch) {
      const key = weekKey(m.purchased_at ?? m.created_at);
      revenueByWeek.set(key, (revenueByWeek.get(key) ?? 0) + merchNetOf(m.amount_kobo));
    }
    for (const r of royaltyEarnings ?? []) {
      const key = weekKey(r.created_at);
      revenueByWeek.set(key, (revenueByWeek.get(key) ?? 0) + (r.amount_kobo ?? 0));
    }
    const weeks = [...revenueByWeek.keys()].sort();
    bars = weeks.slice(-52).map((key) => ({
      key,
      title: `Week of ${key} · ${formatNaira(revenueByWeek.get(key) ?? 0)}`,
      revenueKobo: revenueByWeek.get(key) ?? 0,
      isToday: key === weekKey(new Date().toISOString()),
    }));
  }
  const maxRevenue = Math.max(1, ...bars.map((b) => b.revenueKobo));

  // Momentum: rolling 7 days vs the 7 before it, always on all data -- a
  // business-health read independent of the selected window.
  let thisWeekKobo = 0;
  let lastWeekKobo = 0;
  for (const p of allPurchases) {
    const age = now - new Date(atOf(p)).getTime();
    if (age <= 7 * DAY_MS) thisWeekKobo += netOf(p.amount_kobo);
    else if (age <= 14 * DAY_MS) lastWeekKobo += netOf(p.amount_kobo);
  }
  for (const m of allMerch) {
    const age = now - new Date(m.purchased_at ?? m.created_at).getTime();
    if (age <= 7 * DAY_MS) thisWeekKobo += merchNetOf(m.amount_kobo);
    else if (age <= 14 * DAY_MS) lastWeekKobo += merchNetOf(m.amount_kobo);
  }
  for (const r of royaltyEarnings ?? []) {
    const age = now - new Date(r.created_at).getTime();
    if (age <= 7 * DAY_MS) thisWeekKobo += r.amount_kobo ?? 0;
    else if (age <= 14 * DAY_MS) lastWeekKobo += r.amount_kobo ?? 0;
  }

  // Per-drop breakdown, range-scoped.
  type DropAgg = { count: number; revenueKobo: number; lastSaleAt: string };
  const byDrop = new Map<string, DropAgg>();
  for (const p of purchases) {
    const agg = byDrop.get(p.drop_id) ?? { count: 0, revenueKobo: 0, lastSaleAt: atOf(p) };
    agg.count += 1;
    agg.revenueKobo += netOf(p.amount_kobo);
    const at = atOf(p);
    if (at > agg.lastSaleAt) agg.lastSaleAt = at;
    byDrop.set(p.drop_id, agg);
  }
  const dropRows = [...byDrop.entries()]
    .map(([id, agg]) => ({ id, title: dropTitle.get(id) ?? "Unknown drop", ...agg }))
    .sort((a, b) => b.revenueKobo - a.revenueKobo);

  // Payout history follows the range too (by payout week).
  const payoutCutoffKey =
    cutoff === null ? null : keyForOffsetDaysAgo(rangeDef.days! - 1);
  const payoutRows = (payouts ?? []).filter(
    (p) => payoutCutoffKey === null || p.payout_week >= payoutCutoffKey,
  );

  const weekLabel = (iso: string) => {
    const d = new Date(iso + "T00:00:00Z");
    const month = d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
    const day = d.getUTCDate();
    const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? "" : ` ${d.getUTCFullYear()}`;
    return `${month} ${day}${year}`;
  };

  const axisLabel = (i: number) =>
    bars.length <= 31
      ? bars[i]?.key.slice(5)
      : bars[i]?.key;

  return (
    <ArtistShell
      active="analytics"
      artistName={artist.stage_name}
      avatarUrl={artist.avatar_url ?? null}
      artistId={user.id}
    >
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 sm:px-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-xl font-bold">Analytics</h1>
          <div
            role="tablist"
            aria-label="Time range"
            className="flex gap-1 rounded-lg border border-line p-1"
          >
            {RANGES.map((r) => (
              <Link
                key={r.id}
                role="tab"
                aria-selected={r.id === range}
                href={r.id === "30d" ? "/artist/analytics" : `/artist/analytics?range=${r.id}`}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                  r.id === range ? "bg-surface-2 text-paper" : "text-muted hover:text-paper"
                }`}
              >
                {r.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatBox icon={<ShoppingBag className="h-4 w-4" />} value={String(totalSales)} label="Total sales" />
          <StatBox icon={<Wallet className="h-4 w-4" />} value={formatNaira(revenueKobo)} label={`Revenue (${((10000 - settings.dropCommissionBps) / 100).toFixed(0)}%)`} />
          <StatBox icon={<Users className="h-4 w-4" />} value={String(buyers)} label="Buyers" />
          <StatBox icon={<PiggyBank className="h-4 w-4" />} value={formatNaira(avgPerBuyer)} label="Avg. per buyer" />
        </div>

        {/* Revenue breakdown */}
        <div className="mb-8 rounded-xl border border-line bg-surface p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">Revenue breakdown</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Drop sales</span>
              <span className="font-mono font-bold">
                {formatNaira(purchases.reduce((sum, p) => sum + netOf(p.amount_kobo), 0))}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Merch</span>
              <span className="font-mono font-bold">{formatNaira(merchRevenueKobo)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Streaming royalties</span>
              <span className="font-mono font-bold">{formatNaira(royaltyKobo)}</span>
            </div>
            <div className="border-t border-line pt-2 flex items-center justify-between text-sm font-bold">
              <span>Total</span>
              <span className="font-mono text-accent">{formatNaira(revenueKobo)}</span>
            </div>
          </div>
        </div>

        <div className="mb-8">
          <div className="mb-2 flex items-end justify-between gap-4">
            <h2 className="text-lg font-bold">{rangeDef.heading}</h2>
            <div className="flex items-center gap-2 text-xs text-muted">
              {thisWeekKobo > lastWeekKobo ? (
                <TrendingUp className="h-4 w-4 text-[#34d399]" />
              ) : thisWeekKobo < lastWeekKobo ? (
                <TrendingDown className="h-4 w-4 text-accent" />
              ) : null}
              <span>
                {formatNaira(thisWeekKobo)} this week · {formatNaira(lastWeekKobo)} prior
              </span>
            </div>
          </div>
          {bars.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-muted">
              No sales in this period yet.
            </p>
          ) : (
            <>
              <div className="flex h-36 items-end gap-[3px] rounded-xl border border-line bg-surface p-3">
                {bars.map((b) => (
                  <div
                    key={b.key}
                    title={b.title}
                    className={`relative flex min-w-0 flex-1 flex-col justify-end ${
                      b.isToday ? "bg-accent" : "bg-line-strong"
                    } rounded-t ${b.revenueKobo === 0 ? "opacity-40" : ""}`}
                    style={{ height: `${Math.max(b.revenueKobo / maxRevenue, 0.02) * 100}%` }}
                  />
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-[10px] text-muted">
                <span>{axisLabel(0)}</span>
                <span>{axisLabel(Math.floor(bars.length / 2))}</span>
                <span>{axisLabel(bars.length - 1)}</span>
              </div>
            </>
          )}
        </div>

        {dropRows.length > 0 ? (
          <div className="mb-8">
            <h2 className="mb-4 text-lg font-bold">Sales by drop</h2>
            <div className="divide-y divide-line rounded-xl border border-line">
              {dropRows.map((row) => (
                <div key={row.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{row.title}</div>
                    <div className="mt-1 text-xs text-muted">
                      {row.count} sale{row.count === 1 ? "" : "s"} · last{" "}
                      {new Date(row.lastSaleAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-accent">{formatNaira(row.revenueKobo)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="mb-8 text-sm text-muted">No sales in this period yet.</p>
        )}

        {merch.length > 0 && (
          <div className="mb-8 flex items-center gap-3 rounded-xl border border-line p-4">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">Merch</div>
              <div className="mt-1 text-xs text-muted">
                {merch.length} order{merch.length === 1 ? "" : "s"} · shipped by Preem
              </div>
            </div>
            <div className="text-sm font-bold text-accent">{formatNaira(merchRevenueKobo)}</div>
          </div>
        )}

        <div className="mb-8">
          <h2 className="mb-4 text-lg font-bold">Payout history</h2>
          {payoutRows.length === 0 ? (
            <p className="text-sm text-muted">No payouts in this period yet.</p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line">
              {payoutRows.map((p) => (
                <div key={p.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">Week of {weekLabel(p.payout_week)}</div>
                  </div>
                  <Badge status={p.status === "success" ? "live" : p.status === "pending" ? "pending" : "closed"}>
                    {p.status}
                  </Badge>
                  <div className="text-sm font-bold">{formatNaira(p.amount_kobo)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </ArtistShell>
  );
}
