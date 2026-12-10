import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { clientIp } from "@/lib/rate-limit";
import { rateLimitDb } from "@/lib/rate-limit-db";
import { ARTIST_NAME_TAKEN, isArtistNameTaken } from "@/lib/artist-name";

const schema = z.object({
  stageName: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
  profileLink: z.union([z.string().trim().url().max(300), z.literal("")]).optional(),
});

export async function POST(req: Request) {
  // Unauthenticated account creation + admin notification emails: needs a
  // floor on abuse even though signup itself is open.
  const throttle = await rateLimitDb(`artist-signup:${clientIp(req)}`, {
    windowMs: 60 * 60 * 1000,
    max: 5,
  });
  if (!throttle.allowed) {
    return NextResponse.json(
      { error: "Too many attempts — try again later." },
      { status: 429 },
    );
  }

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { stageName, email, password } = parsed.data;
  const profileLink = parsed.data.profileLink || null;

  const supabase = createAdminClient();

  // Names are unique across Preem (URL slugs come from them), so check
  // before creating an auth user we would only have to delete again.
  if (await isArtistNameTaken(supabase, stageName)) {
    return NextResponse.json({ error: ARTIST_NAME_TAKEN }, { status: 409 });
  }

  // Email ownership MUST be proven before this account is an approved artist.
  // Creating it unconfirmed means no session (and therefore no access to
  // guest purchases matched by email) until the artist confirms via the link
  // Supabase sends. Signing in then calls /api/artist/finish-signup, which is
  // the only place that grants the artist role and approved status.
  const { data: created, error: createError } =
    await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
      user_metadata: { preem_stage_name: stageName, preem_profile_link: profileLink },
    });

  if (createError || !created.user) {
    const message =
      createError?.code === "email_exists"
        ? "An account with this email already exists."
        : "Could not create account.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  // admin.createUser never sends the confirmation email, so without this step
  // the artist is stuck unconfirmed with no link to click. Send it explicitly,
  // and roll the account back if that fails so they can simply try again.
  const mailer = createPublicClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: mailError } = await mailer.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng"}/artist/login`,
    },
  });
  if (mailError) {
    await supabase.auth.admin.deleteUser(created.user.id);
    return NextResponse.json(
      { error: "We couldn't send your confirmation email. Please try again in a few minutes." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true, needsConfirmation: true });
}
