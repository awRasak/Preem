import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { parseBody } from "@/lib/http";

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

// GET: list the fan's shared playlists.
// POST: create a new shared playlist.
export async function GET() {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const admin = createAdminClient();
  let query = admin
    .from("fan_shared_playlists")
    .select("id, name, share_token, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (identity.kind === "user") {
    query = query.eq("fan_user_id", identity.userId);
  } else {
    query = query.eq("fan_phone", identity.session.phone).ilike("fan_email", identity.session.email);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Could not load playlists" }, { status: 500 });
  }

  return NextResponse.json({ playlists: data ?? [] });
}

export async function POST(req: Request) {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, createSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const row: Record<string, unknown> = { name: parsed.data.name };
  if (identity.kind === "user") {
    row.fan_user_id = identity.userId;
  } else {
    row.fan_phone = identity.session.phone;
    row.fan_email = identity.session.email;
  }

  const { data, error } = await admin
    .from("fan_shared_playlists")
    .insert(row)
    .select("id, name, share_token, created_at, updated_at")
    .single();

  if (error) {
    return NextResponse.json({ error: "Could not create playlist" }, { status: 500 });
  }

  return NextResponse.json({ playlist: data }, { status: 201 });
}
