import type { SupabaseClient } from "@supabase/supabase-js";

// Money flow for a curator placement:
//   pending (booked, unpaid) -> artist pays -> active (paid, delivering)
//   active -> admin completes -> completed (curator payout owed)
//   completed -> admin pays curator -> payout paid
//   pending or active (not yet paid out) -> cancelled -> artist wallet credited
// Every transition is conditional on the current state so webhook retries and
// double clicks can't move money twice.

type Campaign = {
  id: string;
  artist_id: string;
  fee_kobo: number;
  status: string;
  payment_status: string;
  payout_status: string;
  payment_reference: string | null;
  previous_payment_references: string[] | null;
};

async function findByReference(supabase: SupabaseClient, reference: string) {
  const { data: live } = await supabase
    .from("curator_campaigns")
    .select("*")
    .eq("payment_reference", reference)
    .maybeSingle();
  if (live) return live as Campaign;
  const { data: byHistory } = await supabase
    .from("curator_campaigns")
    .select("*")
    .contains("previous_payment_references", [reference])
    .maybeSingle();
  return (byHistory as Campaign | null) ?? null;
}

// Credits the artist's wallet with what they paid. The unique campaign_id on
// artist_wallet_entries makes this safe to call twice.
export async function creditCampaignRefund(supabase: SupabaseClient, campaign: Campaign) {
  const { error } = await supabase.from("artist_wallet_entries").upsert(
    {
      artist_id: campaign.artist_id,
      kind: "campaign_refund",
      campaign_id: campaign.id,
      amount_kobo: campaign.fee_kobo,
    },
    { onConflict: "campaign_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`Wallet credit failed: ${error.message}`);
  await supabase
    .from("curator_campaigns")
    .update({ refunded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", campaign.id)
    .is("refunded_at", null);
}

// Called by every gateway webhook and the verify paths. Idempotent.
export async function markCuratorCampaignPaid(
  supabase: SupabaseClient,
  reference: string,
  expectedAmountKobo?: number,
) {
  const campaign = await findByReference(supabase, reference);
  if (!campaign) return null;
  if (campaign.payment_status === "paid") return campaign;

  // Underpayment (tampered popup) must not activate the placement.
  if (typeof expectedAmountKobo === "number" && expectedAmountKobo < campaign.fee_kobo) {
    console.error(
      `markCuratorCampaignPaid refused ${reference}: paid ${expectedAmountKobo} < recorded ${campaign.fee_kobo}`,
    );
    return null;
  }

  const now = new Date().toISOString();
  const nextStatus = campaign.status === "cancelled" ? "cancelled" : "active";
  const { data: updated } = await supabase
    .from("curator_campaigns")
    .update({
      payment_status: "paid",
      paid_at: now,
      status: nextStatus,
      updated_at: now,
    })
    .eq("id", campaign.id)
    .eq("payment_status", "unpaid")
    .select("*")
    .maybeSingle();

  if (!updated) {
    const { data: current } = await supabase
      .from("curator_campaigns")
      .select("*")
      .eq("id", campaign.id)
      .single();
    return current ?? null;
  }

  // Paid after the booking was already cancelled: the money belongs to the
  // artist, so put it back in their wallet.
  if (nextStatus === "cancelled") {
    await creditCampaignRefund(supabase, updated as Campaign);
  }
  return updated;
}

export async function completeCampaign(
  supabase: SupabaseClient,
  campaignId: string,
  input: { streamsDelivered?: number; placementProofUrl?: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: campaign } = await supabase
    .from("curator_campaigns")
    .select("*")
    .eq("id", campaignId)
    .single();
  if (!campaign) return { ok: false, error: "Campaign not found." };
  if (campaign.payment_status !== "paid") {
    return { ok: false, error: "The artist hasn't paid for this placement yet." };
  }
  if (campaign.status !== "active") {
    return { ok: false, error: `Only active placements can be completed (this one is ${campaign.status}).` };
  }
  const { error } = await supabase
    .from("curator_campaigns")
    .update({
      status: "completed",
      payout_status: "owed",
      streams_delivered: input.streamsDelivered ?? campaign.streams_delivered,
      placement_proof_url: input.placementProofUrl ?? campaign.placement_proof_url,
      updated_at: new Date().toISOString(),
    })
    .eq("id", campaignId)
    .eq("status", "active");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function markCuratorPaidOut(
  supabase: SupabaseClient,
  campaignId: string,
  payoutReference: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: campaign } = await supabase
    .from("curator_campaigns")
    .select("*")
    .eq("id", campaignId)
    .single();
  if (!campaign) return { ok: false, error: "Campaign not found." };
  if (campaign.payout_status !== "owed") {
    return { ok: false, error: "This curator payout isn't owed yet." };
  }
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("curator_campaigns")
    .update({
      payout_status: "paid",
      payout_reference: payoutReference,
      payout_paid_at: now,
      updated_at: now,
    })
    .eq("id", campaignId)
    .eq("payout_status", "owed");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function cancelCampaign(
  supabase: SupabaseClient,
  campaignId: string,
): Promise<{ ok: true; refundedKobo: number } | { ok: false; error: string }> {
  const { data: campaign } = await supabase
    .from("curator_campaigns")
    .select("*")
    .eq("id", campaignId)
    .single();
  if (!campaign) return { ok: false, error: "Campaign not found." };
  if (campaign.status === "completed" || campaign.status === "cancelled") {
    return { ok: false, error: `This placement is already ${campaign.status}.` };
  }
  if (campaign.payout_status === "paid") {
    return { ok: false, error: "The curator has already been paid for this placement." };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("curator_campaigns")
    .update({ status: "cancelled", updated_at: now })
    .eq("id", campaignId)
    .in("status", ["pending", "active"]);
  if (error) return { ok: false, error: error.message };

  if (campaign.payment_status === "paid") {
    await creditCampaignRefund(supabase, campaign as Campaign);
    return { ok: true, refundedKobo: campaign.fee_kobo };
  }
  return { ok: true, refundedKobo: 0 };
}

export async function artistWalletCreditsKobo(supabase: SupabaseClient, artistId: string): Promise<number> {
  const { data } = await supabase
    .from("artist_wallet_entries")
    .select("amount_kobo")
    .eq("artist_id", artistId);
  return (data ?? []).reduce((sum, row) => sum + (row.amount_kobo as number), 0);
}
