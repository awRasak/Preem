import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { sweepMonipayPending } from "@/lib/reconcile-monipay";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const result = await sweepMonipayPending(createAdminClient());
  return NextResponse.json({ ok: true, ...result });
}
