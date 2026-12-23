import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";

// Returns a batch of tracks similar to the given track (same genre, different
// artists) for "Radio" / infinite mix. Excludes tracks the fan already owns
// so they don't hear repeats of things in their library.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const trackId = searchParams.get("trackId");
  const exclude = searchParams.get("exclude")?.split(",").filter(Boolean) ?? [];

  if (!trackId) {
    return NextResponse.json({ error: "Missing trackId" }, { status: 400 });
  }

  const admin = createAdminClient();

  // Find the drop and genre for this track.
  const { data: track } = await admin
    .from("drop_tracks")
    .select("id, drop_id, drops(id, genre, artist_id)")
    .eq("id", trackId)
    .single();

  if (!track) {
    return NextResponse.json({ error: "Track not found" }, { status: 404 });
  }

  const drop = Array.isArray(track.drops) ? track.drops[0] : track.drops;
  const genre = drop?.genre ?? "other";
  const artistId = drop?.artist_id;

  // Find drops with the same genre, excluding the current artist's drops.
  const { data: similarDrops } = await admin
    .from("drops")
    .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
    .eq("status", "published")
    .eq("genre", genre)
    .neq("artist_id", artistId ?? "")
    .order("created_at", { ascending: false })
    .limit(20);

  if (!similarDrops || similarDrops.length === 0) {
    // Fall back to any published drops if no same-genre matches.
    const { data: fallback } = await admin
      .from("drops")
      .select("id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)")
      .eq("status", "published")
      .neq("artist_id", artistId ?? "")
      .order("created_at", { ascending: false })
      .limit(20);
    if (!fallback || fallback.length === 0) {
      return NextResponse.json({ tracks: [] });
    }
    // Use fallback instead
    const fallbackDrops = fallback;
    const dropIds = fallbackDrops.map((d) => d.id);
    const { data: trackRows } = await admin
      .from("drop_tracks")
      .select("id, title, drop_id, track_number, lyrics, lyrics_lrc")
      .in("drop_id", dropIds)
      .order("track_number", { ascending: true });

    const excludeSet = new Set(exclude);
    const result = (trackRows ?? [])
      .filter((t) => !excludeSet.has(t.id))
      .slice(0, 10)
      .map((t) => {
        const drop = fallbackDrops.find((d) => d.id === t.drop_id);
        const artist = drop ? (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) : null;
        return {
          trackId: t.id,
          title: t.title,
          artistName: artist?.stage_name ?? "",
          artistId: artist?.id ?? "",
          artworkUrl: drop?.artwork_path ?? null,
          lyrics: t.lyrics ?? null,
          lyricsLrc: t.lyrics_lrc ?? null,
          collectionTitle: drop?.title ?? null,
        };
      });

    return NextResponse.json({ tracks: result });
  }

  // Get tracks from these drops.
  const dropIds = similarDrops.map((d) => d.id);
  const { data: trackRows } = await admin
    .from("drop_tracks")
    .select("id, title, drop_id, track_number, lyrics, lyrics_lrc")
    .in("drop_id", dropIds)
    .order("track_number", { ascending: true });

  const excludeSet = new Set(exclude);
  const result = (trackRows ?? [])
    .filter((t) => !excludeSet.has(t.id))
    .slice(0, 10)
    .map((t) => {
      const drop = similarDrops.find((d) => d.id === t.drop_id);
      const artist = drop ? (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) : null;
      return {
        trackId: t.id,
        title: t.title,
        artistName: artist?.stage_name ?? "",
        artistId: artist?.id ?? "",
        artworkUrl: drop?.artwork_path ?? null,
        lyrics: t.lyrics ?? null,
        lyricsLrc: t.lyrics_lrc ?? null,
        collectionTitle: drop?.title ?? null,
      };
    });

  return NextResponse.json({ tracks: result });
}
