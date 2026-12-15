import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { campaignStatusLabel, type CampaignStatus } from "@/lib/curator-marketplace";
import { CURATOR_MARKUP_BPS, artistTotalKobo } from "@/lib/curator-pricing";

const createSchema = z.object({
  curatorId: z.string().uuid(),
  dropId: z.string().uuid(),
  trackId: z.string().uuid().optional().nullable(),
  startsAt: z.string().datetime().optional().nullable(),
  endsAt: z.string().datetime().optional().nullable(),
});

// Artist books a placement with an approved curator for a release. The price
// is set by the curator's rate plus Preem's markup, worked out here on the
// server. The artist pays through the gateway (see /pay), and the placement
// goes live once that payment is confirmed.
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, createSchema);
  if (!parsed.ok) return parsed.response;
  const { curatorId, dropId, trackId, startsAt, endsAt } = parsed.data;

  const admin = createAdminClient();

  // Verify the drop belongs to this artist.
  const { data: drop } = await admin
    .from("drops")
    .select("id, artist_id, status")
    .eq("id", dropId)
    .single();
  if (!drop || drop.artist_id !== user.id) {
    return NextResponse.json({ error: "Drop not found." }, { status: 404 });
  }

  // Verify the curator exists and is approved.
  const { data: curator } = await admin
    .from("curators")
    .select("id, status, rate_kobo")
    .eq("id", curatorId)
    .eq("status", "approved")
    .single();
  if (!curator) {
    return NextResponse.json({ error: "Curator not found or not approved." }, { status: 404 });
  }
  if (!curator.rate_kobo) {
    return NextResponse.json({ error: "This curator hasn't set a rate yet." }, { status: 400 });
  }

  // Optional track must belong to this drop.
  if (trackId) {
    const { data: track } = await admin
      .from("drop_tracks")
      .select("id")
      .eq("id", trackId)
      .eq("drop_id", dropId)
      .single();
    if (!track) {
      return NextResponse.json({ error: "Track not found on this drop." }, { status: 404 });
    }
  }

  const { data, error } = await admin
    .from("curator_campaigns")
    .insert({
      curator_id: curatorId,
      artist_id: user.id,
      drop_id: dropId,
      track_id: trackId ?? null,
      fee_kobo: artistTotalKobo(curator.rate_kobo),
      curator_rate_kobo: curator.rate_kobo,
      markup_bps: CURATOR_MARKUP_BPS,
      status: "pending",
      payment_status: "unpaid",
      starts_at: startsAt ?? null,
      ends_at: endsAt ?? null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    campaign: { ...data, statusLabel: campaignStatusLabel(data.status) },
  });
}

// Artist lists their own curator campaigns.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("curator_campaigns")
    .select(
      "*, curators:curators(id, name, playlist_name, playlist_url, platform, genre, followers_count)",
    )
    .eq("artist_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    campaigns: ((data ?? []) as Array<{
      id: string;
      curator_id: string;
      artist_id: string;
      drop_id: string;
      track_id: string | null;
      fee_kobo: number;
      status: string;
      starts_at: string | null;
      ends_at: string | null;
      streams_delivered: number;
      placement_proof_url: string | null;
      created_at: string;
      updated_at: string;
      curators: {
        name: string;
        playlist_name: string;
        playlist_url: string;
        platform: string;
        genre: string;
        followers_count: number;
      } | null;
    }>).map((c) => ({
      ...c,
      statusLabel: campaignStatusLabel(c.status as CampaignStatus).label,
    })),
  });
}
