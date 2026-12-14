import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Nav, NavLink } from "@/components/Nav";
import { Avatar } from "@/components/Avatar";
import { Badge } from "@/components/Badge";
import { DropCard } from "@/components/DropCard";
import { DiscoverMore } from "@/components/DiscoverMore";
import { GiftButton } from "@/components/GiftButton";
import {
  FacebookIcon,
  InstagramIcon,
  SnapchatIcon,
  TiktokIcon,
  TwitterIcon,
} from "@/components/SocialIcons";
import { sanitizeBio, formatNaira, isDropLive } from "@/lib/format";
import { artworkFallback } from "@/lib/placeholder";
import { isUuid, dropPath, artistPath } from "@/lib/slug";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getFanIdentity } from "@/lib/fan-identity";
import { FollowButton } from "@/components/FollowButton";
import { MerchCard } from "@/components/MerchCard";
import { ShowCard } from "@/components/ShowCard";
import { artistShareMetadata, artistJsonLd, safeJsonLd } from "@/lib/seo";
import type { Artist, ArtistLink, BioLink, Drop } from "@/lib/types";

// Monday 00:00 UTC of the current week -- "Top gifters" resets on this
// boundary, matching the existing weekly payout cycle's semantics.
function startOfCurrentWeekUTC(): Date {
  const now = new Date();
  const day = now.getUTCDay(); // 0 = Sunday
  const diffToMonday = day === 0 ? 6 : day - 1;
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diffToMonday),
  );
  return monday;
}

const SOCIAL_LINKS = [
  { key: "twitter_url", label: "X / Twitter", Icon: TwitterIcon },
  { key: "instagram_url", label: "Instagram", Icon: InstagramIcon },
  { key: "snapchat_url", label: "Snapchat", Icon: SnapchatIcon },
  { key: "tiktok_url", label: "TikTok", Icon: TiktokIcon },
  { key: "facebook_url", label: "Facebook", Icon: FacebookIcon },
] as const;

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const base = supabase
    .from("artists")
    .select("stage_name, bio, avatar_url, slug")
    .eq("approval_status", "approved");
  const { data: artist } = isUuid(id)
    ? await base.eq("id", id).maybeSingle()
    : await base
        .eq("slug", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
  if (!artist) return {};
  const canonical = `/artist/${artist.slug || id}`;
  const meta = artistShareMetadata({
    stageName: artist.stage_name,
    bio: artist.bio,
    avatarUrl: artist.avatar_url,
  });
  return { ...meta, alternates: { canonical } };
}

export default async function ArtistProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // Params arrive as either the raw uuid (legacy links, bookmarks) or the
  // human-readable slug; collisions on a shared stage name resolve to the
  // newest account.
  const base = supabase
    .from("artists")
    .select("*")
    .eq("approval_status", "approved");

  const { data: artist } = isUuid(id)
    ? await base.eq("id", id).maybeSingle()
    : await base
        .eq("slug", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

  if (!artist) notFound();

  const { data: drops } = await supabase
    .from("drops")
    .select("*")
    .eq("artist_id", artist.id)
    .eq("status", "published")
    .order("created_at", { ascending: false });

  // Drops where this artist is credited via revenue split (joint releases).
  const admin = createAdminClient();
  const { data: splitTrackRows } = await admin
    .from("track_splits")
    .select("track:drop_tracks!inner(drop_id)")
    .eq("artist_id", artist.id);
  const collabDropIds = Array.from(
    new Set(
      ((splitTrackRows ?? []) as Array<{ track: { drop_id: string } | { drop_id: string }[] | null }>)
        .map((r) => (Array.isArray(r.track) ? r.track[0]?.drop_id : r.track?.drop_id))
        .filter((id): id is string => Boolean(id)),
    ),
  ).filter((dropId) => !(drops ?? []).some((d) => d.id === dropId));
  const { data: collabDrops } = collabDropIds.length
    ? await supabase
        .from("drops")
        .select("*, artist:artists!drops_artist_id_fkey(id, stage_name, avatar_url, approval_status)")
        .in("id", collabDropIds)
        .eq("status", "published")
        .order("created_at", { ascending: false })
    : { data: [] as unknown[] };

  const { data: links } = await supabase
    .from("artist_links")
    .select("*")
    .eq("artist_id", artist.id)
    .order("created_at", { ascending: false });

  const { data: bioLinks } = await supabase
    .from("bio_links")
    .select("*")
    .eq("artist_id", artist.id)
    .order("sort_order", { ascending: true });

  const [{ data: merchItems }, { data: zones }, settings] = await Promise.all([
    supabase
      .from("merch_items")
      .select("*")
      .eq("artist_id", artist.id)
      .eq("status", "published")
      .order("created_at", { ascending: false }),
    supabase
      .from("delivery_zones")
      .select("*")
      .order("sort_order", { ascending: true }),
    getPlatformSettings(supabase),
  ]);

  // Pinned "current single" -- hero slot above everything else. Only goes
  // out while published; a draft pin or a cleared pin falls back to the
  // plain newest-first grid below.
  const { data: featuredDrop } = (artist as Artist).featured_drop_id
    ? await supabase
        .from("drops")
        .select("id, title, is_exclusive, min_price_kobo, artwork_path, window_end")
        .eq("id", (artist as Artist).featured_drop_id!)
        .eq("status", "published")
        .maybeSingle()
    : { data: null };

  // Upcoming shows: two reads -- the published shows themselves go through
  // the anon client (RLS public policy), but ticket-sold counts must come
  // from the admin client since show_tickets has no anonymous policy.
  const { data: shows } = await supabase
    .from("shows")
    .select("*, tiers:show_ticket_tiers(id, name, price_kobo, quantity, design, sort_order)")
    .eq("artist_id", artist.id)
    .eq("status", "published")
    .gte("start_at", new Date().toISOString())
    .order("start_at", { ascending: true });

  // Computed with the admin client, server-side only -- amount/email never
  // reach the client, just name + location, per the "not the amounts
  // gifted" requirement.

  const showIds = (shows ?? []).map((s) => s.id);
  const { data: soldTickets } =
    showIds.length > 0
      ? await admin
          .from("show_tickets")
          .select("show_id")
          .in("show_id", showIds)
          .eq("status", "success")
      : { data: [] };

  const soldByShow = new Map<string, number>();
  for (const t of soldTickets ?? []) {
    soldByShow.set(t.show_id, (soldByShow.get(t.show_id) ?? 0) + 1);
  }

  const { data: weekGifts } = await admin
    .from("gifts")
    .select("fan_email, fan_name, fan_location, amount_kobo")
    .eq("artist_id", artist.id)
    .eq("status", "success")
    .gte("created_at", startOfCurrentWeekUTC().toISOString());

  const totalsByFan = new Map<
    string,
    { name: string; location: string | null; totalKobo: number }
  >();
  for (const g of weekGifts ?? []) {
    const entry = totalsByFan.get(g.fan_email);
    if (entry) {
      entry.totalKobo += g.amount_kobo;
      entry.name = g.fan_name;
      entry.location = g.fan_location;
    } else {
      totalsByFan.set(g.fan_email, {
        name: g.fan_name,
        location: g.fan_location,
        totalKobo: g.amount_kobo,
      });
    }
  }
  const topGifters = [...totalsByFan.values()]
    .sort((a, b) => b.totalKobo - a.totalKobo)
    .slice(0, 5);

  const joinedYear = new Date((artist as Artist).created_at).getFullYear();

  // Follow state + social proof. Count is public; whether *this* viewer
  // follows is resolved server-side from their fan identity.
  const [{ count: followerCount }, identity] = await Promise.all([
    admin
      .from("artist_follows")
      .select("id", { count: "exact", head: true })
      .eq("artist_id", artist.id),
    getFanIdentity(),
  ]);
  let initialFollowing = false;
  if (identity) {
    let followingQuery = admin
      .from("artist_follows")
      .select("id", { count: "exact", head: true })
      .eq("artist_id", artist.id);
    followingQuery =
      identity.kind === "user"
        ? followingQuery.eq("fan_user_id", identity.userId)
        : followingQuery.eq("fan_phone", identity.session.phone);
    const { count: followingCount } = await followingQuery;
    initialFollowing = (followingCount ?? 0) > 0;
  }

  const socialLinks = SOCIAL_LINKS.filter(({ key }) => (artist as Artist)[key]);
  const bio = artist.bio ? sanitizeBio(artist.bio) : null;
  // Past this length a bio runs several lines deep and pushes the Releases
  // section — the actual reason someone lands on this page — far down the
  // screen. Collapse it behind a fade that expands on hover instead.
  const bioIsLong = (bio?.length ?? 0) > 180;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            artistJsonLd({
              stageName: artist.stage_name,
              bio: bio,
              avatarUrl: (artist as Artist).avatar_url,
              artistPath: artistPath((artist as Artist).slug || artist.id),
              socialUrls: socialLinks.map(({ key }) => (artist as Artist)[key] as string),
            }),
          ),
        }}
      />
      <Nav>
        <NavLink href="/">← Marketplace</NavLink>
      </Nav>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8">
        <div className="mb-10 flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left">
          <Avatar
            src={(artist as Artist).avatar_url}
            seed={artist.id}
            alt={artist.stage_name}
            size={96}
          />
          <div className="w-full min-w-0">
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-between">
              <h1 className="text-2xl font-bold sm:text-3xl">{artist.stage_name}</h1>
              {socialLinks.length > 0 && (
                <div className="flex items-center gap-3">
                  {socialLinks.map(({ key, label, Icon }) => (
                    <a
                      key={key}
                      href={(artist as Artist)[key]!}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      title={label}
                      className="text-muted transition-colors hover:text-paper"
                    >
                      <Icon className="h-5 w-5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">On Preem since {joinedYear}</p>
            {bio && (
              bioIsLong ? (
                <div className="relative mt-3 max-h-20 max-w-xl overflow-hidden [mask-image:linear-gradient(to_bottom,black_60%,transparent_100%)] transition-[max-height] duration-500 ease-out hover:max-h-[500px] hover:[mask-image:none]">
                  <p className="whitespace-pre-line text-sm text-paper/90">{bio}</p>
                </div>
              ) : (
                <p className="mt-3 max-w-xl whitespace-pre-line text-sm text-paper/90">{bio}</p>
              )
            )}
            {artist.profile_link && (
              <a
                href={artist.profile_link}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-xs font-bold text-accent underline"
              >
                Listen on other platforms →
              </a>
            )}
            <div className="mt-4 flex items-center justify-center gap-4 sm:justify-start">
              <FollowButton
                artistId={artist.id}
                artistName={artist.stage_name}
                followerCount={followerCount ?? 0}
                initialFollowing={initialFollowing}
                hasIdentity={identity !== null}
              />
              <GiftButton artistId={artist.id} artistName={artist.stage_name} variant="button" />
            </div>
          </div>
        </div>

        {featuredDrop && (
          <Link
            href={dropPath(artist.stage_name, featuredDrop.title)}
            className="mb-10 flex items-center gap-4 rounded-xl border border-accent/40 bg-surface p-4 transition-colors hover:border-accent"
          >
            <Image
              src={featuredDrop.artwork_path || artworkFallback(featuredDrop.id)}
              alt={featuredDrop.title}
              width={96}
              height={96}
              className="h-24 w-24 flex-shrink-0 rounded-lg object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-accent">
                Featured release
              </p>
              <p className="truncate text-lg font-bold">{featuredDrop.title}</p>
              <p className="mt-0.5 text-xs text-muted">
                Min. {formatNaira(featuredDrop.min_price_kobo)}
              </p>
            </div>
            {featuredDrop.is_exclusive ? (
              <Badge status="exclusive">EXCLUSIVE</Badge>
            ) : isDropLive(featuredDrop.window_end) ? (
              <Badge status="live">LIVE</Badge>
            ) : (
              <Badge status="closed">Closed</Badge>
            )}
          </Link>
        )}

        {topGifters.length > 0 && (
          <div className="mb-10 rounded-xl border border-line p-4">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
              Top supporters this week
            </h2>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {topGifters.map((g, i) => (
                <div key={i} className="text-sm">
                  <span className="font-bold text-accent">{i + 1}.</span> {g.name}
                  {g.location && <span className="text-muted"> · {g.location}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        {(bioLinks ?? []).length > 0 && (
          <>
            <h2 className="mb-4 text-lg font-bold">Link In Bio</h2>
            <div className="mb-10 space-y-2">
              {(bioLinks as BioLink[]).map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-line bg-surface px-5 py-3.5 text-sm font-bold transition-colors hover:border-line-strong hover:bg-paper/5"
                >
                  <span>{link.label}</span>
                  <span className="text-xs font-bold text-muted">Open →</span>
                </a>
              ))}
            </div>
          </>
        )}

        {(shows ?? []).length > 0 && (
          <>
            <h2 className="mb-4 text-lg font-bold">Upcoming shows</h2>
            <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {(shows ?? []).map((show) => (
                <ShowCard
                  key={show.id}
                  show={{
                    id: show.id,
                    title: show.title,
                    venue: show.venue,
                    city: show.city,
                    start_at: show.start_at,
                    ticket_price_kobo: show.ticket_price_kobo,
                    total_tickets: show.total_tickets,
                    cover_art_path: show.cover_art_path,
                    soldCount: soldByShow.get(show.id) ?? 0,
                    tiers: (show.tiers ?? []).map((t: { id: string; name: string; price_kobo: number; quantity: number; design: string; design_image_path: string | null }) => ({
                      id: t.id,
                      name: t.name,
                      price_kobo: t.price_kobo,
                      quantity: t.quantity,
                      design: t.design,
                      design_image_path: t.design_image_path,
                    })),
                  }}
                />
              ))}
            </div>
          </>
        )}

        <h2 className="mb-4 text-lg font-bold">Releases</h2>
        {(drops ?? []).length === 0 ? (
          <p className="text-sm text-muted">No releases published yet.</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {(drops as Drop[]).map((drop) => (
              <DropCard key={drop.id} drop={{ ...drop, artist }} />
            ))}
          </div>
        )}

        {((collabDrops ?? []) as Array<Drop & { artist?: { approval_status?: string } | null }>).filter((d) => d.artist?.approval_status === "approved").length > 0 && (
          <>
            <h2 className="mb-4 mt-10 text-lg font-bold">Also appears on</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {((collabDrops ?? []) as Array<Drop & { artist?: { id: string; stage_name: string; avatar_url: string | null; approval_status?: string } | null }>)
                .filter((d) => d.artist?.approval_status === "approved")
                .map((drop) => (
                  <DropCard key={drop.id} drop={drop as Drop} />
                ))}
            </div>
          </>
        )}

        {(merchItems ?? []).length > 0 && (
          <>
            <h2 className="mb-4 mt-10 text-lg font-bold">Merch</h2>
            <div className="mb-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {(merchItems as import("@/lib/types").MerchItem[]).map((item) => (
                <MerchCard
                  key={item.id}
                  item={item}
                  artistName={artist.stage_name}
                  zones={(zones ?? []) as import("@/lib/types").DeliveryZone[]}
                  usdRate={settings.ngnPerUsd}
                />
              ))}
            </div>
            <p className="-mt-6 mb-10 text-xs text-muted">
              Ships via Preem. All sales final — problems? Contact Preem support.
            </p>
          </>
        )}

        <DiscoverMore
          artistName={artist.stage_name}
          links={(links ?? []) as ArtistLink[]}
        />
      </main>
    </>
  );
}
