import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parseBody } from "@/lib/http";
import { publicKeyForGateway, resolveGateway } from "@/lib/geo";
import { tooManyRequests, rateLimitCheck, clientIp } from "@/lib/rate-limit";

const schema = z.object({
  artistId: z.string().uuid(),
  amountKobo: z.number().int().positive(),
  fanName: z.string().trim().min(1).max(120),
  fanEmail: z.string().trim().email().optional(),
});

// No minimum tied to any drop's price -- gifts are a separate transaction
// type entirely. This floor exists only so a Paystack transaction fee can
// never exceed the gift itself, not as a pricing decision.
const MIN_GIFT_KOBO = 10000; // ₦100

const RATE_LIMIT_WINDOW_MINUTES = 10;
const RATE_LIMIT_MAX_ATTEMPTS = 10;

export async function POST(req: Request) {
  // Per-email limits below are bypassable when a fan isn't signed in, so an
  // IP-level backstop is needed here just like every other initialize route.
  const ipLimit = rateLimitCheck(`gift-init:${clientIp(req)}`, {
    windowMs: 10 * 60 * 1000,
    max: 20,
  });
  if (!ipLimit.allowed) return tooManyRequests(ipLimit.retryAfterMs);

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { artistId, amountKobo, fanName } = parsed.data;

  if (amountKobo < MIN_GIFT_KOBO) {
    return NextResponse.json(
      { error: "Enter at least ₦100." },
      { status: 400 },
    );
  }

  // A signed-in fan's verified email is used regardless of what the client
  // sent -- never trust a client-supplied email over a session we already
  // verified via OTP.
  const supabase = await createClient();
  const {
    data: { user: sessionUser },
  } = await supabase.auth.getUser();

  const fanEmail = sessionUser?.email ?? parsed.data.fanEmail;
  if (!fanEmail) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  const admin = createAdminClient();

  const settings = await getPlatformSettings(admin);
  // Server-side geo-routing: Nigeria gifts go local (Monipay), everyone
  // else international (Squad). The client never chooses.
  const gateway = resolveGateway(req, settings);
  if (!gateway) {
    return NextResponse.json(
      { error: "Payments aren't available right now." },
      { status: 400 },
    );
  }

  const { data: artist } = await admin
    .from("artists")
    .select("id, approval_status")
    .eq("id", artistId)
    .single();

  if (!artist || artist.approval_status !== "approved") {
    return NextResponse.json({ error: "Artist not found" }, { status: 404 });
  }

  const windowStart = new Date(
    Date.now() - RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  ).toISOString();
  const { count } = await admin
    .from("gifts")
    .select("id", { count: "exact", head: true })
    .eq("fan_email", fanEmail)
    .gte("created_at", windowStart);

  if ((count ?? 0) >= RATE_LIMIT_MAX_ATTEMPTS) {
    // "Later" is when the oldest attempt in this window expires.
    const { data: oldest } = await admin
      .from("gifts")
      .select("created_at")
      .eq("fan_email", fanEmail)
      .gte("created_at", windowStart)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    const retryAfterMs = oldest
      ? Math.max(
          0,
          new Date(oldest.created_at).getTime() +
            RATE_LIMIT_WINDOW_MINUTES * 60 * 1000 -
            Date.now(),
        )
      : RATE_LIMIT_WINDOW_MINUTES * 60 * 1000;
    return tooManyRequests(retryAfterMs);
  }

  // Vercel's edge injects these on every incoming request in production;
  // absent in local dev, which is fine -- location is "where available".
  const city = req.headers.get("x-vercel-ip-city");
  const country = req.headers.get("x-vercel-ip-country");
  const fanLocation = city && country ? `${decodeURIComponent(city)}, ${country}` : country || null;

  const reference = `gift_${crypto.randomUUID()}`;

  const { error: insertError } = await admin.from("gifts").insert({
    artist_id: artistId,
    fan_name: fanName,
    fan_email: fanEmail,
    fan_location: fanLocation,
    fan_user_id: sessionUser?.id ?? null,
    amount_kobo: amountKobo,
    paystack_ref: reference,
    status: "pending",
    gateway,
  });

  if (insertError) {
    return NextResponse.json({ error: "Could not start gift." }, { status: 500 });
  }

  // NOTE: no server-side Monipay /transaction/initialize -- the order must
  // be registered exactly ONCE, by the popup under our metadata reference.
  // Pre-registering here collides with the popup's creation ("Duplicate
  // transaction: order_id already exists"). See checkout/initialize.
  let accessCode: string | undefined;

  return NextResponse.json({
    reference,
    amountKobo,
    fanEmail,
    gateway,
    accessCode,
    publicKey: publicKeyForGateway(gateway),
  });
}
