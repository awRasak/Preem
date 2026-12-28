import { redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Wallet, Users, Radio, BarChart3 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArtistShell } from "@/components/ArtistShell";
import { ApprovalCelebration } from "./ApprovalCelebration";
import { MissingInfoPrompt } from "./MissingInfoPrompt";
import { NeedsAttention } from "./NeedsAttention";
import { WithdrawCard } from "./WithdrawCard";
import { MIN_PAYOUT_KOBO } from "@/lib/payouts";
import { Button } from "@/components/Button";
import { StatBox } from "@/components/StatBox";
import { formatNaira, isDropLive } from "@/lib/format";
import { artworkFallback } from "@/lib/placeholder";
import { applyCommission, getPlatformSettings } from "@/lib/platform-settings";
import {
  findCandidatePurchases,
  loadSheetContext,
  planArtistShares,
} from "@/lib/payout-shares";
import { GiftRow } from "./GiftRow";
import { DropsManager } from "./DropsManager";
import type { Drop, Purchase } from "@/lib/types";

export default async function ArtistDashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/artist/login");

  const settings = await getPlatformSettings(supabase);

  // Everything below is independent of everything else in its wave -- the
  // purchases and track-path queries reach this artist's rows through
  // drops!inner(artist_id) joins instead of waiting for the drops list, so
  // all four fire together instead of stacking seven round-trips on a
  // ~0.3-1.5s-per-query remote database.
  const [
    { data: artist },
    { data: drops },
    { data: successPurchases },
    { data: gifts },
    { data: trackPaths },
    { data: shows },
  ] = await Promise.all([
    createAdminClient().from("artists").select("*").eq("id", user.id).single(),
    supabase
      .from("drops")
      .select("*")
      .eq("artist_id", user.id)
      .neq("status", "archived")
      .order("created_at", { ascending: false }),
    supabase
      .from("purchases")
      .select("drop_id, amount_kobo, fan_phone, drops!inner(artist_id)")
      .eq("status", "success")
      .eq("drops.artist_id", user.id),
    supabase
      .from("gifts")
      .select("*")
      .eq("artist_id", user.id)
      .eq("status", "success")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("drop_tracks")
      .select("drop_id, audio_file_path, drops!inner(artist_id)")
      .eq("drops.artist_id", user.id),
    supabase.from("shows").select("id").eq("artist_id", user.id),
  ]);
  const ownShowIds = (shows ?? []).map((s) => s.id);

  if (!artist) redirect("/artist/login");

  const { data: blockedJobs } = await createAdminClient()
    .from("distribution_jobs")
    .select("drop_id, drops!distribution_jobs_drop_id_fkey!inner(title, artist_id)")
    .in("status", ["failed", "rejected"])
    .eq("drops.artist_id", user.id);
  const blockedReleases = (blockedJobs ?? []).map((j) => {
    const drop = (Array.isArray(j.drops) ? j.drops[0] : j.drops) as { title: string } | null;
    return { id: j.drop_id as string, title: drop?.title ?? "Untitled release" };
  });

  const attentionItems: { label: string; href: string }[] = [];
  if (!artist.rights_holder_name && blockedReleases.length > 0) {
    attentionItems.push({
      label: "Add your full legal name for streaming credits",
      href: `/artist/drops/${blockedReleases[0].id}`,
    });
  }
  for (const r of blockedReleases) {
    attentionItems.push({
      label: `${r.title} was sent back by the stores. Fix it and retry`,
      href: `/artist/drops/${r.id}`,
    });
  }
  for (const d of drops ?? []) {
    if (d.status === "published" && !d.artwork_path) {
      attentionItems.push({ label: `${d.title} has no cover art`, href: `/artist/drops/${d.id}` });
    }
  }

  // Withdrawable balance: this artist's sheet shares of unsettled success
  // rows (own drops plus contributor cuts on others' tracks), minus
  // commission. Admin client, artist-scoped by user.id in every filter --
  // the artist's own client can't reliably read payouts history under RLS.
  const admin = createAdminClient();
  const { data: ownDrops } = await admin
    .from("drops")
    .select("id")
    .eq("artist_id", user.id);
  const ownDropIds = (ownDrops ?? []).map((d) => d.id);
  const candidates = await findCandidatePurchases(admin, user.id, ownDropIds);
  const sheetCtx = await loadSheetContext(
    admin,
    candidates.map((p) => p.track_id).filter((t): t is string => t !== null),
    candidates.map((p) => p.drop_id),
  );
  const { shares } = planArtistShares(user.id, candidates, settings.dropCommissionBps, sheetCtx);
  const [
    { data: unpaidGifts },
    { data: unpaidMerch },
    { data: payoutHistory },
    { data: unpaidTickets },
    { data: distJobs },
    { data: royaltyRows },
  ] = await Promise.all([
    admin
      .from("gifts")
      .select("amount_kobo")
      .eq("artist_id", user.id)
      .eq("status", "success")
      .eq("paid_out", false),
    admin
      .from("merch_orders")
      .select("amount_kobo, merch_items!inner(artist_id)")
      .eq("status", "success")
      .eq("paid_out", false)
      .eq("merch_items.artist_id", user.id),
    admin
      .from("payouts")
      .select("amount_kobo, status, created_at")
      .eq("artist_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    ownShowIds.length > 0
      ? admin
          .from("show_tickets")
          .select("amount_kobo")
          .in("show_id", ownShowIds)
          .eq("status", "success")
          .eq("paid_out", false)
      : Promise.resolve({ data: [] as { amount_kobo: number }[] }),
    ownDropIds.length > 0
      ? admin.from("distribution_jobs").select("drop_id, status").in("drop_id", ownDropIds)
      : Promise.resolve({ data: [] as { drop_id: string; status: string }[] }),
    admin
      .from("royalty_earnings")
      .select("amount_kobo, paid_out")
      .eq("artist_id", user.id),
  ]);
  const distStatusByDrop = new Map(
    ((distJobs ?? []) as { drop_id: string; status: string }[]).map((j) => [j.drop_id, j.status] as [string, string]),
  );
  let withdrawableKobo = 0;
  for (const kobo of shares.values()) withdrawableKobo += kobo;
  // Refunded curator placements sit in the wallet until withdrawn.
  const { data: walletRows } = await admin
    .from("artist_wallet_entries")
    .select("amount_kobo, paid_out")
    .eq("artist_id", user.id);
  withdrawableKobo += (walletRows ?? [])
    .filter((w) => !w.paid_out)
    .reduce((sum, w) => sum + (w.amount_kobo as number), 0);
  withdrawableKobo += (unpaidGifts ?? []).reduce(
    (sum, g) => sum + applyCommission(g.amount_kobo, settings.giftCommissionBps),
    0,
  );
  withdrawableKobo += (unpaidMerch ?? []).reduce(
    (sum, m) => sum + applyCommission(m.amount_kobo, settings.merchCommissionBps),
    0,
  );
  withdrawableKobo += (unpaidTickets ?? []).reduce(
    (sum, t) => sum + applyCommission(t.amount_kobo, settings.showCommissionBps),
    0,
  );
  const royaltyRowList = (royaltyRows ?? []) as { amount_kobo: number; paid_out: boolean }[];
  const royaltyLifetimeKobo = royaltyRowList.reduce((sum, r) => sum + r.amount_kobo, 0);
  const royaltyUnpaidKobo = royaltyRowList
    .filter((r) => !r.paid_out)
    .reduce((sum, r) => sum + r.amount_kobo, 0);
  withdrawableKobo += royaltyUnpaidKobo;
  const { data: payoutDetails } = await createAdminClient()
    .from("artist_payout_details")
    .select("bank_code, account_number, account_name")
    .eq("artist_id", user.id)
    .maybeSingle();
  const hasBankDetails = Boolean(
    payoutDetails?.bank_code && payoutDetails.account_number && payoutDetails.account_name,
  );

  const purchases = (successPurchases ?? []) as unknown as Purchase[];

  // Audio storage paths per drop, handed to the client manager so deleting a
  // drop can also evict its files from the bucket. (Queried in the parallel
  // wave above via drops!inner(artist_id).)
  const audioPathsByDrop = new Map<string, string[]>();
  for (const t of trackPaths ?? []) {
    const list = audioPathsByDrop.get(t.drop_id) ?? [];
    if ("audio_file_path" in t && typeof t.audio_file_path === "string") {
      list.push(t.audio_file_path);
    }
    audioPathsByDrop.set(t.drop_id, list);
  }

  const successPurchasesList = purchases;
  const revenueKobo = successPurchasesList.reduce(
    (sum, p) => sum + applyCommission(p.amount_kobo, settings.dropCommissionBps),
    0,
  );
  const merchRevenueKobo = (unpaidMerch ?? []).reduce(
    (sum, m) => sum + applyCommission(m.amount_kobo, settings.merchCommissionBps),
    0,
  );
  const totalSales = successPurchasesList.length;
  const buyerCount = new Set(purchases.map((p) => p.fan_phone)).size;
  const liveDropCount = (drops ?? []).filter(
    (d) => d.status === "published" && isDropLive(d.window_end),
  ).length;

  const salesByDrop = new Map<string, { count: number; revenueKobo: number }>();
  for (const p of purchases) {
    const entry = salesByDrop.get(p.drop_id) ?? { count: 0, revenueKobo: 0 };
    entry.count += 1;
    entry.revenueKobo += applyCommission(p.amount_kobo, settings.dropCommissionBps);
    salesByDrop.set(p.drop_id, entry);
  }

  const topDrops = (drops ?? [])
    .map((drop) => ({ drop, sales: salesByDrop.get(drop.id) ?? { count: 0, revenueKobo: 0 } }))
    .filter((d) => d.sales.count > 0)
    .sort((a, b) => b.sales.revenueKobo - a.sales.revenueKobo)
    .slice(0, 5);

  return (
    <ArtistShell
      active="home"
      artistName={artist.stage_name}
      avatarUrl={artist.avatar_url ?? null}
      artistId={user.id}
    >
      {!artist.approval_seen && <ApprovalCelebration />}
      <MissingInfoPrompt
        initialRightsHolderName={artist.rights_holder_name ?? null}
        blockedReleases={blockedReleases}
      />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 sm:px-8">
        <NeedsAttention items={attentionItems} />
        {artist.approval_status !== "approved" && (
          <div className="mb-6 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm font-bold">
              {artist.approval_status === "pending"
                ? "Profile under review"
                : "Account not approved"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {artist.approval_status === "pending"
                ? "You can build everything here right away — your public profile and releases go live once an admin reviews your link."
                : "Reach out to the Preem team if you think this is a mistake."}
            </p>
          </div>
        )}
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-bold">Home</h1>
          <div className="flex items-center gap-2">
            <Button href={`/artist/${artist.id ?? user.id}`} variant="outline" className="px-3 py-2 text-xs">
              View profile
            </Button>
            <Button href="/artist/drops/new" variant="primary">
              + New release
            </Button>
          </div>
        </div>

        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatBox
            icon={<Wallet className="h-4 w-4" />}
            value={formatNaira(revenueKobo + merchRevenueKobo + royaltyLifetimeKobo)}
            label="Total revenue"
          />
          <StatBox icon={<Users className="h-4 w-4" />} value={String(buyerCount)} label="Buyers" />
          <StatBox icon={<Radio className="h-4 w-4" />} value={String(liveDropCount)} label="Live releases" />
          <StatBox
            icon={<BarChart3 className="h-4 w-4" />}
            value={String(totalSales)}
            label="Sales"
            href="/artist/analytics"
          />
        </div>

        {/* Revenue breakdown */}
        <div className="mb-8 rounded-xl border border-line bg-surface p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">Revenue breakdown</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Drop sales</span>
              <span className="font-mono font-bold">{formatNaira(revenueKobo)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Merch</span>
              <span className="font-mono font-bold">{formatNaira(merchRevenueKobo)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Streaming royalties</span>
              <span className="font-mono font-bold">{formatNaira(royaltyLifetimeKobo)}</span>
            </div>
            <div className="border-t border-line pt-2 flex items-center justify-between text-sm font-bold">
              <span>Total</span>
              <span className="font-mono text-accent">{formatNaira(revenueKobo + merchRevenueKobo + royaltyLifetimeKobo)}</span>
            </div>
          </div>
        </div>

        <WithdrawCard
          availableKobo={withdrawableKobo}
          minimumKobo={MIN_PAYOUT_KOBO}
          hasBankDetails={hasBankDetails}
          payouts={(payoutHistory ?? []).map((p) => ({
            amount_kobo: p.amount_kobo,
            status: p.status,
            created_at: p.created_at,
          }))}
        />

        <Link
          href="/artist/distribution"
          className="mb-8 flex items-center justify-between gap-4 rounded-xl border border-line bg-surface p-4 transition-colors hover:bg-surface-2"
        >
          <div className="min-w-0">
            <h2 className="text-sm font-bold">Distribution</h2>
            <p className="mt-0.5 text-xs text-muted">
              Releases, ISRCs and streaming royalties
            </p>
          </div>
          <span className="flex-shrink-0 text-right">
            <span className="block font-mono text-sm font-bold text-accent">
              {formatNaira(royaltyLifetimeKobo)}
            </span>
            <span className="block text-[10px] font-bold uppercase tracking-wide text-muted">
              royalties earned
            </span>
          </span>
        </Link>

        {topDrops.length > 0 && (
          <div className="mb-8">
            <h2 className="mb-4 text-lg font-bold">Top releases</h2>
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {topDrops.map(({ drop, sales }, i) => (
                <a
                  key={drop.id}
                  href={`/artist/drops/${drop.id}`}
                  className="flex items-center gap-3 p-4 hover:bg-surface-2"
                >
                  <span className="w-4 flex-shrink-0 text-sm font-bold text-muted">{i + 1}</span>
                  <div className="relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    <Image
                      src={drop.artwork_path || artworkFallback(drop.id)}
                      alt={drop.title}
                      fill
                      className="object-cover"
                      sizes="44px"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{drop.title}</div>
                    <div className="mt-1 text-xs text-muted">
                      {sales.count} sale{sales.count === 1 ? "" : "s"}
                    </div>
                  </div>
                  <div className="flex-shrink-0 text-sm font-bold text-accent">
                    {formatNaira(sales.revenueKobo)}
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Recent activity feed */}
        <div className="mb-8">
          <h2 className="mb-4 text-lg font-bold">Recent activity</h2>
          <div className="divide-y divide-line rounded-xl border border-line">
            {(gifts ?? []).slice(0, 5).map((gift) => (
              <div key={gift.id} className="flex items-center gap-3 p-3">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
                  <span className="text-xs">🎁</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {gift.fan_name} sent a gift
                  </div>
                  <div className="text-xs text-muted">
                    {formatNaira(applyCommission(gift.amount_kobo, settings.giftCommissionBps))} · {new Date(gift.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))}
            {successPurchasesList.slice(0, 5).map((p, i) => (
              <div key={`purchase-${i}`} className="flex items-center gap-3 p-3">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#34d399]/10 text-[#34d399]">
                  <span className="text-xs">🎵</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    New sale
                  </div>
                  <div className="text-xs text-muted">
                    {formatNaira(applyCommission(p.amount_kobo, settings.dropCommissionBps))} · {new Date(p.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))}
            {(gifts ?? []).length === 0 && successPurchasesList.length === 0 && (
              <p className="p-4 text-sm text-muted">No recent activity yet.</p>
            )}
          </div>
        </div>

        {(gifts ?? []).length > 0 && (
          <div className="mb-8">
            <h2 className="mb-4 text-lg font-bold">Recent gifts</h2>
            <div className="divide-y divide-line rounded-xl border border-line">
              {(gifts ?? []).map((gift) => (
                <GiftRow
                  key={gift.id}
                  id={gift.id}
                  fanName={gift.fan_name}
                  fanLocation={gift.fan_location}
                  amountKobo={applyCommission(gift.amount_kobo, settings.giftCommissionBps)}
                  createdAt={gift.created_at}
                  shoutoutSentAt={gift.shoutout_sent_at}
                />
              ))}
            </div>
          </div>
        )}

        <h2 className="mb-4 text-lg font-bold">Your releases</h2>
        <DropsManager
          drops={(drops as Drop[] | null)?.map((drop) => ({
            id: drop.id,
            title: drop.title,
            status: drop.status,
            is_exclusive: drop.is_exclusive,
            window_end: drop.window_end,
            artwork_path: drop.artwork_path,
            salesCount: salesByDrop.get(drop.id)?.count ?? 0,
            revenueKobo: salesByDrop.get(drop.id)?.revenueKobo ?? 0,
            audioPaths: audioPathsByDrop.get(drop.id) ?? [],
            distributionStatus: distStatusByDrop.get(drop.id) ?? null,
          })) ?? []}
        />
      </main>
    </ArtistShell>
  );
}
