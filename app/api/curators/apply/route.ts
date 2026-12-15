import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { clientIp } from "@/lib/rate-limit";
import { rateLimitDb } from "@/lib/rate-limit-db";
import { validateCuratorApplication, curatorExists } from "@/lib/curator-marketplace";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  whatsapp: z.string().trim().max(40).optional().nullable(),
  instagram: z.string().trim().max(60).optional().nullable(),
  playlist_name: z.string().trim().min(2).max(120),
  playlist_url: z.string().trim().url(),
  platform: z.enum(["spotify", "apple_music", "boomplay", "audiomack", "other"]),
  genre: z.string().trim().min(2).max(60),
  followers_count: z.number().int().min(0).max(10_000_000),
  bio: z.string().trim().max(500).optional().nullable(),
  rate_naira: z.number().positive().max(10_000_000),
});

// Public curator intake. A curator applies to join the marketplace; an admin
// reviews and approves before they appear to artists. Rate limited per IP
// and deduplicated by email + playlist URL.
export async function POST(req: Request) {
  const throttle = await rateLimitDb(`curator-apply:${clientIp(req)}`, {
    windowMs: 60 * 60 * 1000,
    max: 3,
  });
  if (!throttle.allowed) {
    return NextResponse.json(
      { error: "Too many applications — try again later." },
      { status: 429 },
    );
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  const checked = validateCuratorApplication(input);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }

  const admin = createAdminClient();
  if (await curatorExists(admin, { email: input.email, playlistUrl: input.playlist_url })) {
    return NextResponse.json(
      { error: "A curator with this email or playlist URL already exists." },
      { status: 409 },
    );
  }

  const { error } = await admin.from("curators").insert({
    name: input.name,
    email: input.email,
    whatsapp: input.whatsapp ?? null,
    instagram: input.instagram ?? null,
    playlist_name: input.playlist_name,
    playlist_url: input.playlist_url,
    platform: input.platform,
    genre: input.genre,
    followers_count: input.followers_count,
    bio: input.bio ?? null,
    rate_kobo: Math.round(input.rate_naira * 100),
    status: "pending",
  });

  if (error) {
    return NextResponse.json({ error: "Could not submit application." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    message: "Application received. An admin will review it before you appear in the marketplace.",
  });
}
