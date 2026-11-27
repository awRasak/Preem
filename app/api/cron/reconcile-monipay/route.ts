import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sweepMonipayPending } from "@/lib/reconcile-monipay";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Daily catch-up: re-verify unpaid Preem rows against Monipay and mark the
// ones that were actually paid. Runs after expire-pendings so a late bank
// transfer that "expired" is still recovered (the mark helpers revive failed
// rows). Idempotent, so overlapping runs are harmless.
export async function GET(req: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return new Response("CRON_SECRET not configured", { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await sweepMonipayPending(createAdminClient());
  console.log("monipay reconciliation:", JSON.stringify(result));
  return NextResponse.json({ ok: true, ...result });
}
