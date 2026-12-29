import Link from "next/link";
import Image from "next/image";
import { createAdminClient } from "@/lib/supabase/admin";
import { artworkFallback } from "@/lib/placeholder";
import { dropPath } from "@/lib/slug";
import type { FanIdentity } from "@/lib/fan-identity";

type NewReleaseRow = {
  id: string;
  title: string;
  artist_id: string;
  artwork_path: string | null;
  created_at: string;
  artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null;
};

// Shows recent published drops the fan hasn't bought yet, prioritizing
// artists they follow. Returns null when there's nothing new.
export async function NewReleasesFeed({
  identity,
}: {
  identity: FanIdentity | null;
}) {
  const admin = createAdminClient();

  // Fetch owned drop IDs so we can exclude them from the feed.
  const ownedDropIds = new Set<string>();
  if (identity?.kind === "user") {
    const { data: purchases } = await admin
      .from("purchases")
      .select("drop_id")
      .eq("fan_user_id", identity.userId)
      .eq("status", "success");
    for (const p of purchases ?? []) ownedDropIds.add(p.drop_id as string);
  } else if (identity?.kind === "phone") {
    const { data: purchases } = await admin
      .from("purchases")
      .select("drop_id")
      .eq("fan_phone", identity.session.phone)
      .ilike("fan_email", identity.session.email)
      .eq("status", "success");
    for (const p of purchases ?? []) ownedDropIds.add(p.drop_id as string);
  }

  // Followed artist IDs (if signed in).
  let followedArtistIds = new Set<string>();
  if (identity?.kind === "user") {
    const { data: follows } = await admin
      .from("artist_follows")
      .select("artist_id")
      .eq("fan_user_id", identity.userId);
    followedArtistIds = new Set((follows ?? []).map((f) => f.artist_id as string));
  } else if (identity?.kind === "phone") {
    const { data: follows } = await admin
      .from("artist_follows")
      .select("artist_id")
      .eq("fan_phone", identity.session.phone);
    followedArtistIds = new Set((follows ?? []).map((f) => f.artist_id as string));
  }

  // Recent published drops (last 14 days).
  // eslint-disable-next-line react-hooks/purity
  const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data: recentDrops } = await admin
    .from("drops")
    .select("id, title, artist_id, artwork_path, created_at, artist:artists!drops_artist_id_fkey(id, stage_name)")
    .eq("status", "published")
    .gte("created_at", twoWeeksAgo)
    .order("created_at", { ascending: false })
    .limit(20);

  if (!recentDrops || recentDrops.length === 0) return null;

  const drops = (recentDrops as NewReleaseRow[]).filter((d) => !ownedDropIds.has(d.id));
  if (drops.length === 0) return null;

  // Sort: followed artists first, then by recency.
  const sorted = [...drops].sort((a, b) => {
    const aFollowed = followedArtistIds.has(a.artist_id) ? 0 : 1;
    const bFollowed = followedArtistIds.has(b.artist_id) ? 0 : 1;
    if (aFollowed !== bFollowed) return aFollowed - bFollowed;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const hasFollowed = sorted.some((d) => followedArtistIds.has(d.artist_id));

  return (
    <section className="mb-10">
      <h2 className="mb-4 text-lg font-bold">
        {hasFollowed ? "New from artists you follow" : "New releases"}
      </h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {sorted.slice(0, 8).map((drop) => {
          const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
          const artistName = artist?.stage_name ?? "";
          const href = artistName
            ? dropPath(artistName, drop.title)
            : `/drop/${drop.id}`;
          return (
            <Link key={drop.id} href={href} prefetch={false} className="group block">
              <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
                <Image
                  src={drop.artwork_path || artworkFallback(drop.id)}
                  alt={drop.title}
                  fill
                  className="object-cover transition-transform group-hover:scale-105"
                  sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                />
              </div>
              <div className="mt-2">
                <div className="truncate text-sm font-medium">{drop.title}</div>
                <div className="truncate text-xs text-muted">{artistName}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
