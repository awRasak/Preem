import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { detectPlatform, fetchOEmbed } from "@/lib/oembed";
import { sendNewArtistSignupEmail } from "@/lib/email";
import { ARTIST_NAME_TAKEN, isArtistNameTaken } from "@/lib/artist-name";

// Second half of artist signup. The account is created unconfirmed by
// /api/artist/signup; Supabase's confirmation link sends the artist back to
// the signup page with a session, and this route is the only place that
// grants the artist role and approved status. Email ownership is therefore
// proven before any privileged row exists.

export async function POST() {
  const sessionClient = await createClient();
  const {
    data: { user },
  } = await sessionClient.auth.getUser();

  if (!user || !user.email_confirmed_at) {
    return NextResponse.json(
      { error: "Confirm your email address first, then continue." },
      { status: 401 },
    );
  }

  const stageName =
    typeof user.user_metadata?.preem_stage_name === "string"
      ? user.user_metadata.preem_stage_name
      : null;
  if (!stageName) {
    return NextResponse.json({ error: "No pending artist signup found." }, { status: 400 });
  }

  const admin = createAdminClient();

  // Idempotent: a refresh or double-click must not create a second role/row.
  const { data: existing } = await admin
    .from("artists")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (existing) return NextResponse.json({ ok: true });

  const { data: roleRow } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (roleRow && roleRow.role !== "artist") {
    return NextResponse.json({ error: "This account already has another role." }, { status: 409 });
  }

  // Name could have been taken while the confirmation email was in flight.
  if (await isArtistNameTaken(admin, stageName)) {
    return NextResponse.json({ error: ARTIST_NAME_TAKEN }, { status: 409 });
  }

  const profileLink =
    typeof user.user_metadata?.preem_profile_link === "string" &&
    user.user_metadata.preem_profile_link
      ? user.user_metadata.preem_profile_link
      : null;
  let avatarUrl: string | null = null;
  if (profileLink) {
    const platform = detectPlatform(profileLink);
    if (platform) {
      const { thumbnailUrl } = await fetchOEmbed(profileLink, platform);
      avatarUrl = thumbnailUrl;
    }
  }

  if (!roleRow) {
    const { error: roleError } = await admin
      .from("user_roles")
      .insert({ user_id: user.id, role: "artist" });
    if (roleError) {
      return NextResponse.json({ error: "Could not finish setting up your artist profile." }, { status: 500 });
    }
  }

  const { error: artistError } = await admin.from("artists").insert({
    id: user.id,
    stage_name: stageName,
    profile_link: profileLink,
    avatar_url: avatarUrl,
    approval_status: "approved",
  });
  if (artistError) {
    return NextResponse.json(
      { error: "Could not finish setting up your artist profile." },
      { status: 500 },
    );
  }

  // Clear the one-time setup marker without clobbering any other metadata.
  await admin.auth.admin.updateUserById(user.id, {
    user_metadata: {
      ...user.user_metadata,
      preem_stage_name: null,
      preem_profile_link: null,
    },
  });

  try {
    const { data: adminRoles } = await admin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    const adminEmails = (
      await Promise.all(
        (adminRoles ?? []).map(async (row) => {
          const { data } = await admin.auth.admin.getUserById(row.user_id);
          return data.user?.email ?? null;
        }),
      )
    ).filter((e): e is string => Boolean(e));
    await sendNewArtistSignupEmail({ to: adminEmails, stageName, email: user.email ?? "", profileLink });
  } catch {
    // Notification is a courtesy, not a requirement for signup to succeed.
  }

  return NextResponse.json({ ok: true });
}
