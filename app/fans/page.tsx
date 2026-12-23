import { cookies } from "next/headers";
import Link from "next/link";
import { Nav, NavLink } from "@/components/Nav";
import { Button } from "@/components/Button";
import { SignOutButton } from "@/components/SignOutButton";
import { DropCard } from "@/components/DropCard";
import { createAdminClient } from "@/lib/supabase/admin";
import { purchaseMatchesIdentity } from "@/lib/fan-ownership";
import { createClient } from "@/lib/supabase/server";
import { PHONE_SESSION_COOKIE, verifyPhoneSessionCookieValue } from "@/lib/phone-session";
import { PhoneLookupForm } from "./PhoneLookupForm";
import { SectionTabs } from "@/components/SectionTabs";
import { PlayerRow } from "./PlayerRow";
import { RecentlyPlayed } from "@/components/RecentlyPlayed";
import { NewReleasesFeed } from "@/components/NewReleasesFeed";
import { FavoritesSection } from "@/components/FavoritesSection";
import { MadeForYou } from "@/components/MadeForYou";
import { FeatureErrorBoundary } from "@/components/FeatureErrorBoundary";
import { PushNotificationToggle } from "@/components/PushNotificationToggle";
import { formatNaira, formatShowDate } from "@/lib/format";
import type { PlayerTrack } from "@/lib/player-context";
import type { Drop } from "@/lib/types";
import { trackPath, dropPath, showPath } from "@/lib/slug";
import { type FanIdentity } from "@/lib/fan-identity";
import {
  NewDropNotifications,
  type FanNotification,
} from "@/components/NewDropNotifications";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng";

function formatPurchaseDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const GHOST_DROPS: Drop[] = [
  {
    id: "ghost-1",
    slug: null,
    artist_id: "ghost-artist-1",
    title: "Your first drop will show up here",
    description: null,
    release_type: "single",
    status: "published",
    genre: "other",
    secondary_genre: null,
    min_price_kobo: 50000,
    artwork_path: null,
    window_start: new Date().toISOString(),
    window_end: null,
    presave_enabled: false,
    archived_at: null,
    is_exclusive: false,
    created_at: new Date().toISOString(),
    artist: { id: "ghost-artist-1", stage_name: "Artist name", avatar_url: null },
  },
  {
    id: "ghost-2",
    slug: null,
    artist_id: "ghost-artist-2",
    title: "Buy access to unlock it",
    description: null,
    release_type: "single",
    status: "published",
    genre: "other",
    secondary_genre: null,
    min_price_kobo: 50000,
    artwork_path: null,
window_start: new Date().toISOString(),
    window_end: null,
    presave_enabled: false,
    archived_at: null,
    is_exclusive: false,
    created_at: new Date().toISOString(),
  },
];

export const revalidate = 0;

const FAN_VIEWS = [
  { key: "music", label: "Music" },
  { key: "tickets", label: "Tickets" },
  { key: "merch", label: "Merch" },
] as const;

export default async function MyDropsPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; view?: string }>;
}) {
  const { sort, view: rawView } = await searchParams;
  const view = rawView === "tickets" || rawView === "merch" ? rawView : "music";
  const sortMode = sort === "az" || sort === "artist" ? sort : "recent";

  const cookieStore = await cookies();
  const phoneSession = verifyPhoneSessionCookieValue(
    cookieStore.get(PHONE_SESSION_COOKIE)?.value,
  );

  const supabase = await createClient();
  const {
    data: { user: fan },
  } = await supabase.auth.getUser();

  // Reuse the identity already resolved above rather than re-reading the
  // session (getFanIdentity would repeat the auth round-trip).
  const identity: FanIdentity | null = fan
    ? { kind: "user", userId: fan.id, email: fan.email ?? null }
    : phoneSession
      ? { kind: "phone", session: phoneSession }
      : null;
  const notifications = identity ? await getNotifications(identity) : [];

  return (
    <>
      <Nav role="fan">
        <PushNotificationToggle />
        <NavLink href="/fans/browse">Browse</NavLink>
        <NavLink href="/fans/search">Search</NavLink>
        <NavLink href="/fans/wrapped">Wrapped</NavLink>
        {(fan || phoneSession) && <SignOutButton redirectTo="/fans" />}
      </Nav>
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
        <NewDropNotifications items={notifications} />

        {fan || phoneSession ? (
          <>
            <SectionTabs
              label="My account sections"
              activeKey={view}
              tabs={FAN_VIEWS.map((v) => ({ key: v.key, label: v.label, href: `/fans?view=${v.key}` }))}
              className="mb-8"
            />
            {view === "music" && (
              <>
                <FeatureErrorBoundary>
                  <NewReleasesFeed
                    identity={
                      fan
                        ? { kind: "user", userId: fan.id, email: fan.email ?? null }
                        : phoneSession
                          ? { kind: "phone", session: phoneSession }
                          : null
                    }
                  />
                </FeatureErrorBoundary>
                <FeatureErrorBoundary>
                  <MadeForYou />
                </FeatureErrorBoundary>
                <FeatureErrorBoundary>
                  <FavoritesSection />
                </FeatureErrorBoundary>
                <FeatureErrorBoundary>
                  <RecentlyPlayed />
                </FeatureErrorBoundary>
                {fan ? (
                  <MyDropsLibrary
                    userId={fan.id}
                    userEmail={fan.email ?? undefined}
                    sortMode={sortMode}
                    continueSection
                  />
                ) : (
                  <MyDropsLibrary
                    phone={phoneSession!.phone}
                    email={phoneSession!.email}
                    sortMode={sortMode}
                    continueSection
                  />
                )}
              </>
            )}
            {view === "tickets" &&
              (fan ? (
                <ShowTicketsSection userId={fan.id} userEmail={fan.email ?? undefined} />
              ) : (
                <ShowTicketsSection phone={phoneSession!.phone} email={phoneSession!.email} />
              ))}
            {view === "merch" &&
              (fan ? (
                <MerchOrdersSection userId={fan.id} userEmail={fan.email ?? undefined} />
              ) : (
                <MerchOrdersSection phone={phoneSession!.phone} email={phoneSession!.email} />
              ))}
          </>
        ) : (
          <PhoneLookupForm />
        )}
      </main>
    </>
  );
}

// Unseen "new drop" banners for everything this fan follows. Runs on the
// server so the identity never round-trips through the client.
async function getNotifications(identity: FanIdentity): Promise<FanNotification[]> {
  const admin = createAdminClient();
  let followsQuery = admin.from("artist_follows").select("id");
  followsQuery =
    identity.kind === "user"
      ? followsQuery.eq("fan_user_id", identity.userId)
      : followsQuery.eq("fan_phone", identity.session.phone);
  const { data: follows } = await followsQuery;
  const followIds = (follows ?? []).map((f) => f.id as string);
  if (followIds.length === 0) return [];

  const { data: notifications } = await admin
    .from("fan_notifications")
    .select("id, drop_id, drops(title, artist:artists!drops_artist_id_fkey(stage_name))")
    .in("follow_id", followIds)
    .is("seen_at", null)
    .order("created_at", { ascending: false })
    .limit(5);

  return (notifications ?? []).flatMap((n) => {
    type Row = {
      id: string;
      drops: { title: string; artist: { stage_name: string } | { stage_name: string }[] | null } | null;
    };
    const row = n as unknown as Row;
    const drop = row.drops;
    if (!drop) return [];
    const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
    const artistName = artist?.stage_name ?? "";
    const href = dropPath(artistName, drop.title);
    const text = `${artistName} just released "${drop.title}" on Preem — listen here: ${APP_URL}${href}`;
    return [
      {
        id: row.id,
        artistName,
        dropTitle: drop.title,
        dropHref: href,
        whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
      },
    ];
  });
}

type DropInfo = {
  id: string;
  title: string;
  artwork_path: string | null;
  artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null;
};

type TrackInfo = {
  id: string;
  drop_id: string;
  track_number: number;
  title: string;
  lyrics: string | null;
  lyrics_lrc: string | null;
  canvas_video_path: string | null;
};

async function MyDropsLibrary({
  phone,
  email,
  userId,
  userEmail,
  sortMode,
  continueSection,
}: {
  phone?: string;
  email?: string;
  userId?: string;
  userEmail?: string;
  sortMode: "recent" | "az" | "artist";
  continueSection: boolean;
}) {
  const admin = createAdminClient();

  const baseSelect = () =>
    admin
      .from("purchases")
      .select("id, drop_id, track_id, purchased_at, amount_kobo, fan_user_id, fan_email, fan_phone")
      .eq("status", "success")
      .order("purchased_at", { ascending: false });

  // Signed-in fan: purchases linked to their account OR matching their
  // OTP-verified session email. Without the email half, guest checkouts
  // that skipped OTP linking (fan_user_id empty) render an empty library
  // the moment the fan signs in -- the receipt link led Ugochukwu here.
  // Two queries (not one .or()) so emails with ,() can't break the filter.
  type PurchaseRow = {
    id: string;
    drop_id: string;
    track_id: string | null;
    purchased_at: string | null;
    amount_kobo: number;
    fan_user_id: string | null;
    fan_email: string | null;
    fan_phone: string | null;
  };
  let purchases: PurchaseRow[] | null = null;
  if (userId) {
    const [byUser, byEmail] = await Promise.all([
      baseSelect().eq("fan_user_id", userId),
      userEmail
        ? baseSelect().ilike("fan_email", userEmail)
        : Promise.resolve({ data: [] as PurchaseRow[] | null }),
    ]);
    const seen = new Set<string>();
    purchases = [...(byUser.data ?? []), ...(byEmail.data ?? [])].filter(
      (p) => !seen.has(p.id) && (seen.add(p.id), true),
    ).filter((p) =>
      purchaseMatchesIdentity(
        { fan_user_id: p.fan_user_id, fan_email: p.fan_email, fan_phone: p.fan_phone },
        { kind: "user", userId: userId!, email: userEmail ?? null },
      ),
    ) as PurchaseRow[];
  } else {
    // Phone sessions are scoped to both checkout identity halves.
    const { data } = await baseSelect()
      .eq("fan_phone", phone!)
      .ilike("fan_email", email!);
    purchases = (data ?? []) as PurchaseRow[];
  }

  if (!purchases || purchases.length === 0) {
    return (
      <div>
        <h2 className="mb-4 text-lg font-bold">Your library</h2>
        <p className="mb-6 text-sm text-muted">
          Nothing here yet — buy access to a drop and it&apos;ll show up here permanently.
        </p>
        <Button href="/" variant="primary" className="mb-8">
          Browse live drops
        </Button>
        <div className="grid grid-cols-2 gap-4 opacity-40 sm:grid-cols-3">
          {GHOST_DROPS.map((drop) => (
            <div key={drop.id} className="pointer-events-none select-none">
              <DropCard drop={drop} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // What a fan paid for each drop, and when — purchases is already sorted
  // most-recent-first, so the first row seen per drop is its purchase date;
  // amounts are summed since a drop can be bought as a bundle plus
  // individual tracks across separate checkouts.
  const purchaseSummaryByDrop = new Map<string, { totalKobo: number; purchasedAt: string | null }>();
  for (const p of purchases) {
    const entry = purchaseSummaryByDrop.get(p.drop_id);
    if (entry) {
      entry.totalKobo += p.amount_kobo;
    } else {
      purchaseSummaryByDrop.set(p.drop_id, { totalKobo: p.amount_kobo, purchasedAt: p.purchased_at });
    }
  }

  const bundleDropIds = [...new Set(purchases.filter((p) => !p.track_id).map((p) => p.drop_id))];
  const specificTrackIds = [...new Set(purchases.filter((p) => p.track_id).map((p) => p.track_id as string))];
  const dropIdsInOrder = [...new Set(purchases.map((p) => p.drop_id))];

  const { data: dropsData } = await admin
    .from("drops")
    .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
    .in("id", dropIdsInOrder);
  const dropById = new Map((dropsData as DropInfo[] | null ?? []).map((d) => [d.id, d]));

  const trackQueries = [];
  if (bundleDropIds.length > 0) {
    trackQueries.push(
      admin
        .from("drop_tracks")
        .select("id, drop_id, track_number, title, lyrics, lyrics_lrc, canvas_video_path")
        .in("drop_id", bundleDropIds),
    );
  }
  if (specificTrackIds.length > 0) {
    trackQueries.push(
      admin
        .from("drop_tracks")
        .select("id, drop_id, track_number, title, lyrics, lyrics_lrc, canvas_video_path")
        .in("id", specificTrackIds),
    );
  }
  const trackResults = await Promise.all(trackQueries);
  const trackById = new Map<string, TrackInfo>();
  for (const res of trackResults) {
    for (const t of (res.data as TrackInfo[] | null) ?? []) {
      trackById.set(t.id, t);
    }
  }

  const tracksByDrop = new Map<string, TrackInfo[]>();
  for (const t of trackById.values()) {
    const list = tracksByDrop.get(t.drop_id) ?? [];
    list.push(t);
    tracksByDrop.set(t.drop_id, list);
  }
  for (const list of tracksByDrop.values()) {
    list.sort((a, b) => a.track_number - b.track_number);
  }

  const unsortedRows = dropIdsInOrder
    .map((dropId) => {
      const drop = dropById.get(dropId);
      if (!drop) return null;
      const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
      const tracks = tracksByDrop.get(dropId) ?? [];
      return { dropId, drop, artistName: artist?.stage_name ?? "", artistId: artist?.id ?? "", tracks };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  const rowTitle = (r: (typeof unsortedRows)[number]) =>
    r.tracks.length <= 1 ? (r.tracks[0]?.title ?? r.drop.title) : r.drop.title;
  const rows = [...unsortedRows].sort((a, b) => {
    if (sortMode === "az") return rowTitle(a).localeCompare(rowTitle(b));
    if (sortMode === "artist")
      return (
        a.artistName.localeCompare(b.artistName) || rowTitle(a).localeCompare(rowTitle(b))
      );
    return 0;
  });

  // The fan's whole library, in display order — lets Next/Previous on the
  // player bar continue seamlessly across drops, not just within one.
  const queue: PlayerTrack[] = rows.flatMap(({ dropId, drop, artistName, artistId, tracks }) => {
    if (tracks.length <= 1) {
      const track = tracks[0];
      return [
        {
          trackId: track?.id ?? dropId,
          title: track?.title ?? drop.title,
          artistName,
          artistId,
          artworkUrl: drop.artwork_path,
          canvasVideoUrl: track?.canvas_video_path ?? null,
          lyrics: track?.lyrics ?? null,
          lyricsLrc: track?.lyrics_lrc ?? null,
          collectionTitle: drop.title,
        },
      ];
    }
    return tracks.map((track) => ({
      trackId: track.id,
      title: track.title,
      artistName,
      artistId,
      artworkUrl: drop.artwork_path,
      canvasVideoUrl: track.canvas_video_path ?? null,
      lyrics: track.lyrics,
      lyricsLrc: track.lyrics_lrc,
      collectionTitle: drop.title,
    }));
  });

  // Continue listening: the first few playable items in display order.
  const continueItems = rows
    .flatMap(({ dropId, drop, artistName, artistId, tracks }) =>
      (tracks.length <= 1 ? [tracks[0]] : tracks).map((track) => ({
        dropId,
        trackId: track?.id ?? dropId,
        title: track?.title ?? drop.title,
        artistName,
        artistId,
        artworkUrl: drop.artwork_path,
        canvasVideoUrl: track?.canvas_video_path ?? null,
        lyrics: track?.lyrics ?? null,
        lyricsLrc: track?.lyrics_lrc ?? null,
        sharePath: trackPath(artistName, drop.title, track?.title),
      })),
    )
    .slice(0, 5);

  const sortPill = (mode: "recent" | "az" | "artist", label: string) => (
    <Link
      key={mode}
      href={mode === "recent" ? "/fans" : `/fans?sort=${mode}`}
      aria-current={sortMode === mode ? "true" : undefined}
      className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
        sortMode === mode
          ? "bg-surface-2 text-paper"
          : "text-muted hover:text-paper"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div>
      {continueSection && continueItems.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-4 text-lg font-bold">Continue listening</h2>
          <div className="divide-y divide-line rounded-xl border border-line">
            {continueItems.map((t) => (
              <PlayerRow
                key={t.trackId}
                dropId={t.dropId}
                trackId={t.trackId}
                title={t.title}
                artistName={t.artistName}
                artistId={t.artistId}
                artworkUrl={t.artworkUrl}
                lyrics={t.lyrics}
                lyricsLrc={t.lyricsLrc}
                sharePath={t.sharePath}
                queue={queue}
              />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Your library</h2>
          <div className="flex items-center gap-1">
            {sortPill("recent", "Recent")}
            {sortPill("az", "A–Z")}
            {sortPill("artist", "Artist")}
          </div>
        </div>
        <div>
        {rows.map(({ dropId, drop, artistName, artistId, tracks }) => {
          const summary = purchaseSummaryByDrop.get(dropId);
          const purchaseNote = summary
            ? `${formatNaira(summary.totalKobo)} · ${formatPurchaseDate(summary.purchasedAt)}`
            : "";

          if (tracks.length <= 1) {
            const track = tracks[0];
            return (
              <PlayerRow
                key={dropId}
                dropId={dropId}
                trackId={track?.id ?? dropId}
                title={track?.title ?? drop.title}
                artistName={artistName}
                artistId={artistId}
                artworkUrl={drop.artwork_path}
                lyrics={track?.lyrics}
                lyricsLrc={track?.lyrics_lrc}
                sharePath={trackPath(artistName, drop.title, track?.title)}
                purchaseNote={purchaseNote}
                queue={queue}
              />
            );
          }

          return (
            <div key={dropId} className="border-b border-line py-3 last:border-none">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <div className="text-sm font-bold">{drop.title}</div>
                <div className="flex-shrink-0 text-[11px] text-muted">{purchaseNote}</div>
              </div>
              <div className="pl-2">
                {tracks.map((track) => (
                  <PlayerRow
                    key={track.id}
                    dropId={dropId}
                    trackId={track.id}
                    title={track.title}
                    artistName={artistName}
                    artistId={artistId}
                    artworkUrl={drop.artwork_path}
                    lyrics={track.lyrics}
                    lyricsLrc={track.lyrics_lrc}
                    sharePath={trackPath(artistName, drop.title, track.title)}
                    queue={queue}
                  />
                ))}
              </div>
            </div>
          );
        })}
        </div>
      </section>
    </div>
  );
}

// Physical orders for this fan, matched the same way as the library above:
// auth fans by account email, phone sessions by both identity halves.
// Fulfillment is Preem ops; returns are manual via support either way.
async function MerchOrdersSection({
  userId,
  userEmail,
  phone,
  email,
}: {
  userId?: string;
  userEmail?: string;
  phone?: string;
  email?: string | null;
}) {
  const admin = createAdminClient();
  const base = () =>
    admin
      .from("merch_orders")
      .select("id, quantity, amount_kobo, status, fulfillment, created_at, merch_items(title)")
      .in("status", ["success", "pending"])
      .order("created_at", { ascending: false })
      .limit(20);
  let rows: unknown[] = [];
  if (phone && email) {
    const { data } = await base().eq("fan_phone", phone).ilike("fan_email", email);
    rows = data ?? [];
  } else if (userId || userEmail) {
    const qs = [];
    if (userId) qs.push(base().eq("fan_user_id", userId));
    if (userEmail) qs.push(base().ilike("fan_email", userEmail));
    const res = await Promise.all(qs);
    const seen = new Set<string>();
    rows = res.flatMap((r) => r.data ?? []).filter((o: { id: string }) => {
      if (seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    });
  } else {
    return null;
  }
  const merchIdentity =
    phone && email
      ? { kind: "phone" as const, session: { phone, email: email! } }
      : userId || userEmail
        ? { kind: "user" as const, userId: userId!, email: userEmail ?? null }
        : null;
  if (merchIdentity) {
    rows = rows.filter((o) => {
      const r = o as { fan_user_id?: string | null; fan_email?: string | null; fan_phone?: string | null };
      return purchaseMatchesIdentity(
        { fan_user_id: r.fan_user_id ?? null, fan_email: r.fan_email ?? null, fan_phone: r.fan_phone ?? null },
        merchIdentity,
      );
    });
  }
  const orders = rows as unknown as {
    id: string;
    quantity: number;
    amount_kobo: number;
    status: string;
    fulfillment: string;
    created_at: string;
    merch_items: { title: string } | { title: string }[] | null;
  }[];
  if (orders.length === 0) return null;

  const stepLabel: Record<string, string> = {
    pending: "Confirming payment",
    preparing: "Preparing",
    shipped: "Shipped",
    delivered: "Delivered",
  };

  return (
    <section className="mb-10 mt-10">
      <h2 className="mb-4 text-lg font-bold">Your merch orders</h2>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {orders.map((o) => {
          const item = Array.isArray(o.merch_items) ? o.merch_items[0] : o.merch_items;
          return (
            <div key={o.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {o.quantity} × {item?.title ?? "Item"}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {o.status === "pending" ? "Confirming payment" : (stepLabel[o.fulfillment] ?? o.fulfillment)}
                </div>
              </div>
              <div className="text-sm font-bold">{formatNaira(o.amount_kobo)}</div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">
        Shipped by Preem. Problems with an order? Contact Preem support.
      </p>
    </section>
  );
}

async function ShowTicketsSection({
  userId,
  userEmail,
  phone,
  email,
}: {
  userId?: string;
  userEmail?: string;
  phone?: string;
  email?: string | null;
}) {
  const admin = createAdminClient();
  const base = () =>
    admin
      .from("show_tickets")
      .select(
        "id, amount_kobo, status, paystack_ref, created_at, purchased_at, fan_user_id, fan_email, fan_phone, shows(id, slug, title, venue, city, start_at, cover_art_path, status)",
      )
      .eq("status", "success")
      .order("created_at", { ascending: false })
      .limit(20);
  let rows: unknown[] = [];
  if (phone && email) {
    const { data } = await base().eq("fan_phone", phone).ilike("fan_email", email);
    rows = data ?? [];
  } else if (userId || userEmail) {
    const qs = [];
    if (userId) qs.push(base().eq("fan_user_id", userId));
    if (userEmail) qs.push(base().ilike("fan_email", userEmail));
    const res = await Promise.all(qs);
    const seen = new Set<string>();
    rows = res.flatMap((r) => r.data ?? []).filter((o: { id: string }) => {
      if (seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    });
  } else {
    return null;
  }

  const ticketIdentity =
    phone && email
      ? { kind: "phone" as const, session: { phone, email: email! } }
      : userId || userEmail
        ? { kind: "user" as const, userId: userId!, email: userEmail ?? null }
        : null;
  if (ticketIdentity) {
    rows = rows.filter((o) => {
      const r = o as { fan_user_id?: string | null; fan_email?: string | null; fan_phone?: string | null };
      return purchaseMatchesIdentity(
        { fan_user_id: r.fan_user_id ?? null, fan_email: r.fan_email ?? null, fan_phone: r.fan_phone ?? null },
        ticketIdentity,
      );
    });
  }
  const tickets = rows as unknown as {
    id: string;
    amount_kobo: number;
    status: string;
    paystack_ref: string;
    ticket_code: string;
    created_at: string;
    purchased_at: string | null;
    shows:
      | {
          id: string;
          slug: string | null;
          title: string;
          venue: string | null;
          city: string | null;
          start_at: string;
          cover_art_path: string | null;
          status: string;
        }
      | {
          id: string;
          slug: string | null;
          title: string;
          venue: string | null;
          city: string | null;
          start_at: string;
          cover_art_path: string | null;
          status: string;
        }[]
      | null;
  }[];

  if (tickets.length === 0) return null;

  return (
    <section className="mb-10 mt-10">
      <h2 className="mb-4 text-lg font-bold">Your tickets</h2>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {tickets.map((t) => {
          const show = Array.isArray(t.shows) ? t.shows[0] : t.shows;
          const where = [show?.venue, show?.city].filter(Boolean).join(" · ") || "Venue TBA";
          const cancelled = show?.status === "cancelled";
          return (
            <div key={t.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {show ? (
                    <Link href={showPath(show.slug || show.id)} className="hover:underline">
                      {show.title}
                    </Link>
                  ) : (
                    "Show"
                  )}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {show ? `${formatShowDate(show.start_at)} · ${where}` : "Details unavailable"}
                  {cancelled ? " · Cancelled by artist" : ""}
                </div>
                <div className="mt-1 font-mono text-[11px] text-muted">Ref {t.paystack_ref}</div>
                {t.ticket_code && (
                  <div className="mt-2 rounded-lg border border-accent/30 bg-accent/10 p-2 text-center">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Entry pass
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-accent">
                      {t.ticket_code}
                    </div>
                    <img
                      src={`/api/ticket-qr?code=${encodeURIComponent(t.ticket_code)}`}
                      alt="QR code"
                      className="mx-auto mt-2 h-20 w-20 rounded"
                      loading="lazy"
                    />
                  </div>
                )}
              </div>
              <div className="text-right">
                <div className="text-sm font-bold">{formatNaira(t.amount_kobo)}</div>
                <div className="text-[11px] text-muted">Paid</div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">
        Keep your reference handy for entry. A receipt was sent to your email.
      </p>
    </section>
  );
}
