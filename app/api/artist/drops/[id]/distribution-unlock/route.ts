import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolveGateway, publicKeyForGateway } from "@/lib/geo";
import { distributionEligibility } from "@/lib/distribution/unlock";
import { streetDateFor, type TrackForDistribution } from "@/lib/distribution/mapper";
import { preflightDistribution } from "@/lib/distribution/preflight";

// Start the one-time distribution unlock payment for one of the artist's
// drops. The amount is priced SERVER-side from the drop's real audio track
// count -- the client only ever sends nothing. Same gateway rules as fan
// checkout (geo-routed, client never chooses) and the same never-pre-create
// rule: no Monipay/Squad transaction is initiated here, the popup registers
// itself under the returned reference. The gateway webhook flips the row to
// 'paid' via markDistributionUnlockSuccess.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: drop } = await admin
    .from("drops")
    .select(
      "id, artist_id, title, release_type, genre, window_end, artwork_path, artist:artists!drops_artist_id_fkey(stage_name, rights_holder_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!drop || drop.artist_id !== user.id) {
    return NextResponse.json({ error: "Drop not found" }, { status: 404 });
  }

  const [{ data: trackRows }, settings] = await Promise.all([
    admin
      .from("drop_tracks")
      .select("id, title, track_number, audio_file_path, collaborators, lyrics, lyrics_lrc")
      .eq("drop_id", id)
      .order("track_number", { ascending: true }),
    getPlatformSettings(admin),
  ]);
  const tracks = (trackRows ?? []) as TrackForDistribution[];

  const eligibility = await distributionEligibility({
    admin,
    dropId: id,
    trackCount: Math.max(tracks.filter((t) => t.audio_file_path).length, 1),
  });
  if (eligibility.unlocked) {
    return NextResponse.json({ error: "Already unlocked." }, { status: 409 });
  }

  // Never take money for a release the local QC gate will refuse. This is the
  // same preflight submitDropJob runs, so a drop that can pay but can't
  // distribute fails here instead of after the charge.
  const artistRow = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
  const preflight = await preflightDistribution({
    admin,
    drop: {
      id: drop.id,
      title: drop.title,
      release_type: drop.release_type,
      genre: drop.genre,
      window_end: drop.window_end,
      artwork_path: drop.artwork_path,
      artist: { stage_name: artistRow?.stage_name ?? "" },
    },
    tracks,
    streetDate: streetDateFor(drop.window_end, null),
    rightsHolderName: artistRow?.rights_holder_name ?? null,
  });
  if (!preflight.ok) {
    return NextResponse.json(
      { error: preflight.error, issues: preflight.issues },
      { status: 400 },
    );
  }

  const gateway = resolveGateway(req, settings);
  if (!gateway) {
    return NextResponse.json(
      { error: "Payments aren't available right now." },
      { status: 400 },
    );
  }

  const reference = `preem_${crypto.randomUUID()}`;
  // Re-initializing (abandoned popup, new attempt) rotates the reference --
  // the popup must create the order itself under a fresh one (see the NOTE
  // in app/api/checkout/initialize/route.ts). Retire the old reference onto
  // the row instead of overwriting it: a payment completed under it before
  // the retry must still be able to unlock the drop (0042).
  const { data: previous } = await admin
    .from("distribution_unlocks")
    .select("reference, previous_references")
    .eq("drop_id", id)
    .maybeSingle();
  const history = [...(previous?.previous_references ?? [])];
  if (previous?.reference && previous.reference !== reference) {
    history.push(previous.reference);
  }

  const { error: upsertError } = await admin.from("distribution_unlocks").upsert(
    {
      drop_id: id,
      reference,
      previous_references: history,
      amount_kobo: eligibility.priceKobo,
      status: "pending",
    },
    { onConflict: "drop_id" },
  );
  if (upsertError) {
    return NextResponse.json(
      { error: "Could not start checkout." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    reference,
    amountKobo: eligibility.priceKobo,
    gateway,
    publicKey: publicKeyForGateway(gateway),
    email: user.email ?? "",
  });
}
