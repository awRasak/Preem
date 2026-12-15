import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import {
  cancelCampaign,
  completeCampaign,
  markCuratorPaidOut,
} from "@/lib/curator-campaigns";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("complete"),
    streamsDelivered: z.number().int().min(0).optional(),
    placementProofUrl: z.string().trim().url().optional().nullable(),
  }),
  z.object({
    action: z.literal("pay_curator"),
    payoutReference: z.string().trim().min(3).max(120),
  }),
  z.object({
    action: z.literal("cancel"),
  }),
]);

// Admin moves a placement through its money steps. Each action is a
// conditional state change in lib/curator-campaigns, so repeats are refused
// instead of paying out or refunding twice.
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await parseBody(req, actionSchema);
  if (!parsed.ok) return parsed.response;

  const { id } = await params;
  const admin = createAdminClient();
  const input = parsed.data;

  const result =
    input.action === "complete"
      ? await completeCampaign(admin, id, {
          streamsDelivered: input.streamsDelivered,
          placementProofUrl: input.placementProofUrl,
        })
      : input.action === "pay_curator"
        ? await markCuratorPaidOut(admin, id, input.payoutReference)
        : await cancelCampaign(admin, id);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 409 });
  }
  return NextResponse.json({
    ok: true,
    ...("refundedKobo" in result ? { refundedKobo: result.refundedKobo } : {}),
  });
}
