import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFanIdentity } from "@/lib/fan-identity";
import { parseBody } from "@/lib/http";

const schema = z.object({
  trackId: z.string().uuid(),
  durationSeconds: z.number().int().min(0).optional(),
});

// Records a play event for listening history.
export async function POST(req: Request) {
  const identity = await getFanIdentity();
  if (!identity) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const row: Record<string, unknown> = {
    track_id: parsed.data.trackId,
    duration_seconds: parsed.data.durationSeconds ?? null,
  };
  if (identity.kind === "user") {
    row.fan_user_id = identity.userId;
  } else {
    row.fan_phone = identity.session.phone;
    row.fan_email = identity.session.email;
  }

  await admin.from("fan_listening_history").insert(row);

  return NextResponse.json({ ok: true });
}
