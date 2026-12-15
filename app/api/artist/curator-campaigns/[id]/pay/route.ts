import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolveGateway, publicKeyForGateway } from "@/lib/geo";

// Start the gateway payment for a booked placement. The amount is the
// server-side total (curator rate + markup) stored on the campaign, never a
// client value. Same rules as fan checkout: the gateway is geo-routed, and the
// popup creates the order under a fresh reference. The webhook marks the
// campaign paid (see markCuratorCampaignPaid).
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
  const { data: campaign } = await admin
    .from("curator_campaigns")
    .select("id, artist_id, status, payment_status, fee_kobo, payment_reference, previous_payment_references")
    .eq("id", id)
    .maybeSingle();
  if (!campaign || campaign.artist_id !== user.id) {
    return NextResponse.json({ error: "Placement not found." }, { status: 404 });
  }
  if (campaign.status !== "pending" || campaign.payment_status !== "unpaid") {
    return NextResponse.json(
      { error: "This placement doesn't need a payment right now." },
      { status: 409 },
    );
  }

  const settings = await getPlatformSettings(admin);
  const gateway = resolveGateway(req, settings);
  if (!gateway) {
    return NextResponse.json({ error: "Payments aren't available right now." }, { status: 400 });
  }

  // A retry rotates the reference. The popup creates its order under a fresh
  // one, and a payment finished under an earlier one is still matched through
  // previous_payment_references.
  const reference = `preem_curator_${crypto.randomUUID()}`;
  const history = [...(campaign.previous_payment_references ?? [])];
  if (campaign.payment_reference && campaign.payment_reference !== reference) {
    history.push(campaign.payment_reference);
  }

  const { error } = await admin
    .from("curator_campaigns")
    .update({
      payment_reference: reference,
      previous_payment_references: history,
      payment_gateway: gateway,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Could not start checkout." }, { status: 500 });
  }

  return NextResponse.json({
    reference,
    amountKobo: campaign.fee_kobo,
    gateway,
    publicKey: publicKeyForGateway(gateway),
    email: user.email ?? "",
  });
}
