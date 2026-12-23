import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { parseBody } from "@/lib/http";

const schema = z.object({
  trackId: z.string().uuid(),
  rating: z.number().int().min(-1).max(1),
});

// GET: fetch the fan's rating for a track (or all ratings).
// POST: set a rating (1 = thumbs up, -1 = thumbs down, 0 = remove).
export async function GET(req: Request) {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const trackId = searchParams.get("trackId");

  const admin = createAdminClient();
  let query = admin.from("fan_track_ratings").select("track_id, rating");

  if (identity.kind === "user") {
    query = query.eq("fan_user_id", identity.userId);
  } else {
    query = query.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }

  if (trackId) {
    query = query.eq("track_id", trackId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Could not load ratings" }, { status: 500 });
  }

  if (trackId) {
    const row = (data ?? []).find((r) => r.track_id === trackId);
    return NextResponse.json({ rating: row?.rating ?? 0 });
  }

  return NextResponse.json({
    ratings: (data ?? []).reduce((acc: Record<string, number>, r) => {
      acc[r.track_id] = r.rating;
      return acc;
    }, {}),
  });
}

export async function POST(req: Request) {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { trackId, rating } = parsed.data;

  if (rating === 0) {
    // Remove rating.
    let query = admin.from("fan_track_ratings").delete().eq("track_id", trackId);
    if (identity.kind === "user") {
      query = query.eq("fan_user_id", identity.userId);
    } else {
      query = query.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
    }
    await query;
    return NextResponse.json({ ok: true, rating: 0 });
  }

  const row: Record<string, unknown> = { track_id: trackId, rating };
  if (identity.kind === "user") {
    row.fan_user_id = identity.userId;
  } else {
    row.fan_phone = identity.session.phone;
    row.fan_email = identity.session.email;
  }

  const { error } = await admin.from("fan_track_ratings").upsert(row, {
    onConflict: identity.kind === "user" ? "fan_user_id,track_id" : "fan_phone,fan_email,track_id",
  });

  if (error) {
    return NextResponse.json({ error: "Could not save rating" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, rating });
}
