import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { parseBody } from "@/lib/http";

const postSchema = z.object({
  trackId: z.string().uuid(),
});

// GET: list the fan's favorite track IDs.
// POST: add a track to favorites.
// DELETE: remove a track from favorites (trackId in body).
export async function GET() {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const admin = createAdminClient();
  let query = admin
    .from("fan_favorites")
    .select("track_id, created_at, drop_tracks(id, title, drop_id, track_number, lyrics, lyrics_lrc, drops(id, title, artwork_path, artist:artists!drops_artist_id_fkey(id, stage_name)))")
    .order("created_at", { ascending: false });

  if (identity.kind === "user") {
    query = query.eq("fan_user_id", identity.userId);
  } else {
    query = query.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Could not load favorites" }, { status: 500 });
  }

  const tracks = (data ?? []).map((r) => {
    const track = Array.isArray(r.drop_tracks) ? r.drop_tracks[0] : r.drop_tracks;
    const drop = track ? (Array.isArray(track.drops) ? track.drops[0] : track.drops) : null;
    const artist = drop ? (Array.isArray(drop.artist) ? drop.artist[0] : drop.artist) : null;
    return {
      id: track?.id ?? r.track_id,
      title: track?.title ?? "Track",
      drop_id: track?.drop_id ?? "",
      drop_title: drop?.title ?? "",
      artist_name: artist?.stage_name ?? "",
      artist_id: artist?.id ?? "",
      artwork_url: drop?.artwork_path ?? null,
    };
  });

  return NextResponse.json({
    favorites: (data ?? []).map((r) => r.track_id as string),
    tracks,
  });
}

export async function POST(req: Request) {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, postSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const row: Record<string, unknown> = { track_id: parsed.data.trackId };
  if (identity.kind === "user") {
    row.fan_user_id = identity.userId;
  } else {
    row.fan_phone = identity.session.phone;
    row.fan_email = identity.session.email;
  }

  const { error } = await admin.from("fan_favorites").upsert(row, {
    onConflict: identity.kind === "user" ? "fan_user_id,track_id" : "fan_phone,fan_email,track_id",
  });

  if (error) {
    return NextResponse.json({ error: "Could not add favorite" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, postSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  let query = admin.from("fan_favorites").delete().eq("track_id", parsed.data.trackId);

  if (identity.kind === "user") {
    query = query.eq("fan_user_id", identity.userId);
  } else {
    query = query.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ error: "Could not remove favorite" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
