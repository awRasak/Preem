import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { getFanIdentity } from "@/lib/fan-identity";
import { purchaseMatchesIdentity } from "@/lib/fan-ownership";

const SIGNED_URL_EXPIRY_SECONDS = 300;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ trackId: string }> },
) {
  const { trackId } = await params;
  // Validate before it reaches any PostgREST filter string below.
  if (!UUID_RE.test(trackId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const admin = createAdminClient();

  const { data } = await admin
    .from("drop_tracks")
    .select("id, drop_id, audio_file_path, drop:drops(artist_id)")
    .eq("id", trackId)
    .single();

  let track = data as
    | {
        id: string;
        drop_id: string;
        audio_file_path: string;
        drop: { artist_id: string } | { artist_id: string }[] | null;
      }
    | null;

  if (!track) {
    // The id may be a DROP id -- admins stream a drop's first track through
    // this route (card preview buttons only know the drop, not a track).
    // Mirrors the preview route's "first track, ascending" rule so both
    // endpoints resolve the same track for the same id.
    const { data: byDrop } = await admin
      .from("drop_tracks")
      .select("id, drop_id, audio_file_path, drop:drops(artist_id)")
      .eq("drop_id", trackId)
      .order("track_number", { ascending: true })
      .limit(1)
      .maybeSingle();
    track = (byDrop as typeof track) ?? null;
  }

  if (!track) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // When the id was a drop (field-resolved above), purchases are matched
  // against the actual first track, not the drop id.
  const resolvedTrackId = track.id;

  const artistId = Array.isArray(track.drop) ? track.drop[0]?.artist_id : track.drop?.artist_id;

  let authorized = false;
  // Only fans who paid count as listeners. Artists and admins streaming their
  // own catalogue are not recorded.
  let paidListener = false;

  const identity = await getFanIdentity();

  if (identity?.kind === "phone") {
    // Access rule: a success purchase on this drop with track_id = this
    // track OR track_id IS NULL (bought the whole release) unlocks it.
    const { data: candidates } = await admin
      .from("purchases")
      .select("fan_user_id, fan_email, fan_phone")
      .eq("drop_id", track.drop_id)
      .eq("status", "success")
      .or(`track_id.eq.${resolvedTrackId},track_id.is.null`);
    if ((candidates ?? []).some((c) => purchaseMatchesIdentity(c, identity))) {
      authorized = true;
      paidListener = true;
    }
  }

  if (!authorized && identity?.kind === "user") {
    if (identity.userId === artistId) {
      authorized = true;
    } else {
      const supabase = await createServerClient();
      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", identity.userId)
        .maybeSingle();
      if (roleRow?.role === "admin") {
        authorized = true;
      } else {
        // Signed-in fan: purchases linked to their account, or matching
        // their verified session email. Without this branch, guest
        // purchases that skipped OTP linking (fan_user_id empty) -- and
        // any fan without the phone cookie in this browser -- get 403 on
        // songs they paid for.
        const { data: candidates } = await admin
          .from("purchases")
          .select("fan_user_id, fan_email, fan_phone")
          .eq("drop_id", track.drop_id)
          .eq("status", "success")
          .or(`track_id.eq.${resolvedTrackId},track_id.is.null`);
        if ((candidates ?? []).some((c) => purchaseMatchesIdentity(c, identity))) {
          authorized = true;
          paidListener = true;
        }
      }
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const { data: signed, error } = await admin.storage
    .from("audio")
    .createSignedUrl(track.audio_file_path, SIGNED_URL_EXPIRY_SECONDS);

  if (error || !signed) {
    return NextResponse.json({ error: "Could not load track" }, { status: 500 });
  }

  if (paidListener && identity) {
    // Best effort: a failed stream log must never block playback.
    await admin
      .from("track_plays")
      .insert({
        track_id: resolvedTrackId,
        drop_id: track.drop_id,
        fan_phone: identity.kind === "phone" ? identity.session.phone : null,
        fan_email:
          identity.kind === "phone"
            ? identity.session.email ?? null
            : identity.email?.toLowerCase() ?? null,
        fan_user_id: identity.kind === "user" ? identity.userId : null,
      })
      .then(({ error: logError }) => {
        if (logError) console.error("track_plays insert failed:", logError.message);
      });
  }

  return NextResponse.json({ url: signed.signedUrl });
}
