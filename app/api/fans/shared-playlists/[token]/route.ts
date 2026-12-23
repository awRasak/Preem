import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";

const addTrackSchema = z.object({
  trackId: z.string().uuid(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
});

// GET: fetch a shared playlist with its tracks (public — anyone with the token).
// POST: add a track to a shared playlist (public — anyone can add).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: playlist } = await admin
    .from("fan_shared_playlists")
    .select("id, name, share_token, created_at")
    .eq("share_token", token)
    .single();

  if (!playlist) {
    return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
  }

  const { data: trackRows } = await admin
    .from("fan_shared_playlist_tracks")
    .select("track_id, position, added_at, added_by_phone, added_by_email, drop_tracks(id, title, drop_id, track_number, lyrics, lyrics_lrc, drops(id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)))")
    .eq("playlist_id", playlist.id)
    .order("position", { ascending: true });

  return NextResponse.json({ playlist, tracks: trackRows ?? [] });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const parsed = await parseBody(req, addTrackSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();

  const { data: playlist } = await admin
    .from("fan_shared_playlists")
    .select("id")
    .eq("share_token", token)
    .single();

  if (!playlist) {
    return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
  }

  // Get current max position.
  const { data: last } = await admin
    .from("fan_shared_playlist_tracks")
    .select("position")
    .eq("playlist_id", playlist.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextPosition = (last?.position ?? -1) + 1;

  const { error } = await admin.from("fan_shared_playlist_tracks").upsert(
    {
      playlist_id: playlist.id,
      track_id: parsed.data.trackId,
      position: nextPosition,
      added_by_phone: parsed.data.phone ?? null,
      added_by_email: parsed.data.email ?? null,
    },
    { onConflict: "playlist_id,track_id" },
  );

  if (error) {
    return NextResponse.json({ error: "Could not add track" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
