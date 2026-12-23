import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { parseBody } from "@/lib/http";

const addTrackSchema = z.object({
  trackId: z.string().uuid(),
});

// POST: add a track to a playlist.
// DELETE: remove a track from a playlist (trackId in body).
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: playlistId } = await params;
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, addTrackSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();

  // Verify ownership.
  let ownerQuery = admin.from("fan_playlists").select("id").eq("id", playlistId);
  if (identity.kind === "user") {
    ownerQuery = ownerQuery.eq("fan_user_id", identity.userId);
  } else {
    ownerQuery = ownerQuery.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }
  const { data: playlist } = await ownerQuery.maybeSingle();
  if (!playlist) {
    return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
  }

  // Get current max position.
  const { data: last } = await admin
    .from("fan_playlist_tracks")
    .select("position")
    .eq("playlist_id", playlistId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextPosition = (last?.position ?? -1) + 1;

  const { error } = await admin.from("fan_playlist_tracks").upsert(
    {
      playlist_id: playlistId,
      track_id: parsed.data.trackId,
      position: nextPosition,
    },
    { onConflict: "playlist_id,track_id" },
  );

  if (error) {
    return NextResponse.json({ error: "Could not add track" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: playlistId } = await params;
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, addTrackSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();

  // Verify ownership.
  let ownerQuery = admin.from("fan_playlists").select("id").eq("id", playlistId);
  if (identity.kind === "user") {
    ownerQuery = ownerQuery.eq("fan_user_id", identity.userId);
  } else {
    ownerQuery = ownerQuery.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }
  const { data: playlist } = await ownerQuery.maybeSingle();
  if (!playlist) {
    return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
  }

  const { error } = await admin
    .from("fan_playlist_tracks")
    .delete()
    .eq("playlist_id", playlistId)
    .eq("track_id", parsed.data.trackId);

  if (error) {
    return NextResponse.json({ error: "Could not remove track" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
