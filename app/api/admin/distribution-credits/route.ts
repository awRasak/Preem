import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBody } from "@/lib/http";
import {
  getDistributionCreditBalance,
  recordDistributionPurchase,
} from "@/lib/distribution/credits";

export const dynamic = "force-dynamic";

const purchaseSchema = z.object({
  reference: z.string().trim().min(1).max(200),
  // Naira, converted to kobo here so the UI can stay human-readable.
  amountNaira: z.number().min(0).max(1_000_000),
  credits: z.number().int().min(1).max(100_000),
  note: z.string().trim().max(300).optional(),
});

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const balance = await getDistributionCreditBalance(createAdminClient());
  return NextResponse.json(balance);
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const raw = await parseBody(req, z.unknown());
  if (!raw.ok) return raw.response;
  const parsed = purchaseSchema.safeParse(raw.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid purchase" },
      { status: 400 },
    );
  }

  const { reference, amountNaira, credits, note } = parsed.data;
  const ok = await recordDistributionPurchase({
    admin: createAdminClient(),
    reference,
    amountKobo: Math.round(amountNaira * 100),
    credits,
    note: note ?? null,
  });
  if (!ok) {
    return NextResponse.json({ error: "Could not record that purchase." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
