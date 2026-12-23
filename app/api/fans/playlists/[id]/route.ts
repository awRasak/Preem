import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { parseBody } from "@/lib/http";

const renameSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

// GET: fetch a playlist with its tracks.
// PUT: rename a playlist.
// DELETE: delete a playlist.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: playlistId } = await params;
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const admin = createAdminClient();

  let ownerQuery = admin.from("fan_playlists").select("id, name, created_at, updated_at").eq("id", playlistId);
  if (identity.kind === "user") {
    ownerQuery = ownerQuery.eq("fan_user_id", identity.userId);
  } else {
    ownerQuery = ownerQuery.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }
  const { data: playlist, error: pErr } = await ownerQuery.single();
  if (pErr || !playlist) {
    return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
  }

  const { data: trackRows } = await admin
    .from("fan_playlist_tracks")
    .select("track_id, position, added_at, drop_tracks(id, title, drop_id, track_number, lyrics, lyrics_lrc, drops(id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)))")
    .eq("playlist_id", playlistId)
    .order("position", { ascending: true });

  return NextResponse.json({ playlist, tracks: trackRows ?? [] });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: playlistId } = await params;
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, renameSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  let ownerQuery = admin.from("fan_playlists").update({ name: parsed.data.name, updated_at: new Date().toISOString() }).eq("id", playlistId);
  if (identity.kind === "user") {
    ownerQuery = ownerQuery.eq("fan_user_id", identity.userId);
  } else {
    ownerQuery = ownerQuery.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }

  const { data, error } = await ownerQuery.select("id, name").single();
  if (error || !data) {
    return NextResponse.json({ error: "Could not rename playlist" }, { status: 500 });
  }

  return NextResponse.json({ playlist: data });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: playlistId } = await params;
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const admin = createAdminClient();
  let ownerQuery = admin.from("fan_playlists").delete().eq("id", playlistId);
  if (identity.kind === "user") {
    ownerQuery = ownerQuery.eq("fan_user_id", identity.userId);
  } else {
    ownerQuery = ownerQuery.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }

  const { error } = await ownerQuery;
  if (error) {
    return NextResponse.json({ error: "Could not delete playlist" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
