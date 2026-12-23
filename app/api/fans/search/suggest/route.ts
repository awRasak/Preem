import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dropPath } from "@/lib/slug";

// Returns autocomplete suggestions for artists, drops, and songs.
// Minimum 2 characters. Returns up to 5 of each type.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();

  if (q.length < 2) {
    return NextResponse.json({ artists: [], drops: [], tracks: [] });
  }

  const admin = createAdminClient();
  const like = `%${q}%`;

  const [{ data: artists }, { data: drops }, { data: tracks }] = await Promise.all([
    admin
      .from("artists")
      .select("id, stage_name, avatar_url")
      .eq("approval_status", "approved")
      .ilike("stage_name", like)
      .order("stage_name", { ascending: true })
      .limit(5),
    admin
      .from("drops")
      .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
      .eq("status", "published")
      .ilike("title", like)
      .order("created_at", { ascending: false })
      .limit(5),
    admin
      .from("drop_tracks")
      .select("id, title, drop_id, drops(id, title, artist:artists!drops_artist_id_fkey(id, stage_name))")
      .ilike("title", like)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  // Filter tracks to only published drops.
  const { data: liveDropIds } = await admin
    .from("drops")
    .select("id")
    .eq("status", "published")
    .in("id", (tracks ?? []).map((t) => t.drop_id));
  const liveIds = new Set((liveDropIds ?? []).map((d) => d.id));

  const artistSuggestions = (artists ?? []).map((a) => ({
    type: "artist" as const,
    id: a.id,
    name: a.stage_name,
    avatarUrl: a.avatar_url,
    href: `/artist/${a.id}`,
  }));

  const dropSuggestions = (drops ?? []).map((d) => {
    const artist = Array.isArray(d.artist) ? d.artist[0] : d.artist;
    return {
      type: "drop" as const,
      id: d.id,
      name: d.title,
      artistName: artist?.stage_name ?? "",
      artworkUrl: d.artwork_path,
      href: artist?.stage_name ? dropPath(artist.stage_name, d.title) : `/drop/${d.id}`,
    };
  });

  const trackSuggestions = ((tracks ?? []) as { id: string; title: string; drop_id: string; drops: { id: string; title: string; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null } | { id: string; title: string; artist: { id: string; stage_name: string } | { id: string; stage_name: string }[] | null }[] | null }[])
    .filter((t) => liveIds.has(t.drop_id))
    .map((t) => {
      const drop = Array.isArray(t.drops) ? t.drops[0] : t.drops;
      const artist = drop ? (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) : null;
      return {
        type: "track" as const,
        id: t.id,
        name: t.title,
        artistName: artist?.stage_name ?? "",
        dropTitle: drop?.title ?? "",
        href: artist?.stage_name && drop ? dropPath(artist.stage_name, drop.title) : `/drop/${t.drop_id}`,
      };
    });

  return NextResponse.json({
    artists: artistSuggestions,
    drops: dropSuggestions,
    tracks: trackSuggestions,
  });
}
