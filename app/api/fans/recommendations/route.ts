import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { dropPath } from "@/lib/slug";

// Collaborative filtering: "fans who bought what you bought also bought X".
// Returns up to 8 recommended drops the fan hasn't purchased yet.
export async function GET() {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ drops: [] });
  }

  const admin = createAdminClient();

  // 1. Get the fan's purchased drop IDs.
  let purchasedQuery = admin.from("purchases").select("drop_id").eq("status", "success");
  if (identity.kind === "user") {
    purchasedQuery = purchasedQuery.eq("fan_user_id", identity.userId);
  } else {
    purchasedQuery = purchasedQuery.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }
  const { data: myPurchases } = await purchasedQuery;
  const myDropIds = new Set((myPurchases ?? []).map((p) => p.drop_id as string));

  if (myDropIds.size === 0) {
    // No purchase history — fall back to recent popular drops.
    const { data: recent } = await admin
      .from("drops")
      .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(8);
    return NextResponse.json({ drops: formatDrops(recent ?? [], new Set()) });
  }

  // 2. Find other fans who bought the same drops.
  const { data: coBuyers } = await admin
    .from("purchases")
    .select("fan_user_id, fan_phone, fan_email, drop_id")
    .eq("status", "success")
    .in("drop_id", [...myDropIds]);

  // Collect unique co-buyer identities.
  const coBuyerKeys = new Set<string>();
  for (const c of coBuyers ?? []) {
    const key = c.fan_user_id
      ? `u:${c.fan_user_id}`
      : `p:${c.fan_phone}:${c.fan_email}`;
    coBuyerKeys.add(key);
  }

  // 3. Find drops those co-buyers also purchased (that this fan hasn't).
  // Weighted scoring: recent purchases by co-buyers score higher.
  const recommendations = new Map<string, number>(); // dropId → score

  const coBuyerUserIds = [...coBuyerKeys]
    .filter((k) => k.startsWith("u:"))
    .map((k) => k.slice(2));
  const coBuyerPhones = [...coBuyerKeys]
    .filter((k) => k.startsWith("p:"))
    .map((k) => {
      const parts = k.slice(2).split(":");
      return { phone: parts[0], email: parts.slice(1).join(":") };
    });

  // Query purchases by co-buyers with timestamps for recency weighting.
  const coBuyerPurchases: { drop_id: string; created_at: string }[] = [];

  if (coBuyerUserIds.length > 0) {
    const { data } = await admin
      .from("purchases")
      .select("drop_id, created_at")
      .eq("status", "success")
      .in("fan_user_id", coBuyerUserIds);
    coBuyerPurchases.push(...(data ?? []));
  }

  for (const { phone, email } of coBuyerPhones) {
    const { data } = await admin
      .from("purchases")
      .select("drop_id, created_at")
      .eq("status", "success")
      .eq("fan_phone", phone)
      .ilike("fan_email", email);
    coBuyerPurchases.push(...(data ?? []));
  }

  // Score: each co-buyer purchase = base + recency bonus.
  // Purchases within the last 30 days get +0.5 extra.
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  for (const p of coBuyerPurchases) {
    if (!myDropIds.has(p.drop_id)) {
      const base = 1;
      const recencyBonus = new Date(p.created_at).getTime() > thirtyDaysAgo ? 0.5 : 0;
      const current = recommendations.get(p.drop_id) ?? 0;
      recommendations.set(p.drop_id, current + base + recencyBonus);
    }
  }

  // 4. Genre affinity: boost drops in genres the fan has purchased.
  const { data: myDropDetails } = await admin
    .from("drops")
    .select("genre")
    .in("id", [...myDropIds]);
  const genreCounts = new Map<string, number>();
  for (const d of myDropDetails ?? []) {
    const g = d.genre ?? "other";
    genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
  }

  // Find published drops in preferred genres that the fan doesn't own.
  const preferredGenres = [...genreCounts.keys()];
  if (preferredGenres.length > 0) {
    const { data: genreDrops } = await admin
      .from("drops")
      .select("id")
      .eq("status", "published")
      .in("genre", preferredGenres);
    for (const d of genreDrops ?? []) {
      if (!myDropIds.has(d.id)) {
        const current = recommendations.get(d.id) ?? 0;
        // +0.5 per genre match (weaker than co-purchase signal)
        recommendations.set(d.id, current + 0.5);
      }
    }
  }

  // 5. Also boost drops from followed artists.
  let followedArtistIds: string[] = [];
  if (identity.kind === "user") {
    const { data: follows } = await admin
      .from("artist_follows")
      .select("artist_id")
      .eq("fan_user_id", identity.userId);
    followedArtistIds = (follows ?? []).map((f) => f.artist_id as string);
  } else {
    const { data: follows } = await admin
      .from("artist_follows")
      .select("artist_id")
      .eq("fan_phone", identity.session.phone);
    followedArtistIds = (follows ?? []).map((f) => f.artist_id as string);
  }

  if (followedArtistIds.length > 0) {
    const { data: followedDrops } = await admin
      .from("drops")
      .select("id")
      .eq("status", "published")
      .in("artist_id", followedArtistIds);
    for (const d of followedDrops ?? []) {
      if (!myDropIds.has(d.id)) {
        recommendations.set(d.id, (recommendations.get(d.id) ?? 0) + 2);
      }
    }
  }

  // 5. Sort by score, take top 8.
  const topIds = [...recommendations.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);

  if (topIds.length === 0) {
    // Fallback: recent popular drops.
    const { data: recent } = await admin
      .from("drops")
      .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(8);
    return NextResponse.json({ drops: formatDrops(recent ?? [], myDropIds) });
  }

  const { data: recDrops } = await admin
    .from("drops")
    .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
    .in("id", topIds);

  return NextResponse.json({ drops: formatDrops(recDrops ?? [], myDropIds) });
}

function formatDrops(
  drops: { id: string; title: string; artwork_path: string | null; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null }[],
  owned: Set<string>,
) {
  return drops
    .filter((d) => !owned.has(d.id))
    .map((d) => {
      const artist = Array.isArray(d.artist) ? d.artist[0] : d.artist;
      return {
        id: d.id,
        title: d.title,
        artistName: artist?.stage_name ?? "",
        artistId: artist?.id ?? "",
        artworkUrl: d.artwork_path,
        href: artist?.stage_name ? `/artist/${artist.id}` : `/drop/${d.id}`,
      };
    });
}
