import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import { campaignStatusLabel } from "@/lib/curator-marketplace";

const updateSchema = z.object({
  status: z.enum(["pending", "active", "completed", "cancelled", "disputed"]).optional(),
  streamsDelivered: z.number().int().min(0).optional(),
  placementProofUrl: z.string().trim().url().optional().nullable(),
});

// Admin updates a campaign's status, streams delivered, or placement proof.
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, updateSchema);
  if (!parsed.ok) return parsed.response;

  const { id } = await params;
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("curator_campaigns")
    .update({
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
      ...(parsed.data.streamsDelivered !== undefined
        ? { streams_delivered: parsed.data.streamsDelivered }
        : {}),
      ...(parsed.data.placementProofUrl !== undefined
        ? { placement_proof_url: parsed.data.placementProofUrl }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    campaign: { ...data, statusLabel: campaignStatusLabel(data.status) },
  });
}
