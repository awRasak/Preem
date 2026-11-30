import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { submitDropJob } from "@/lib/distribution/submit";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Once Tunearo auto top-up is enabled, a failed "no credits" submission just
// needs another attempt after the card has been charged. Keep the retry slow
// so a zero-balance account isn't hammered, and count only credit-shaped
// errors so real upload/QC failures stay with the artist/admin.
const RETRY_AFTER_MS = 6 * 60 * 60 * 1000;
const SCAN_LIMIT = 100;
const BATCH_LIMIT = 3;

function isCreditError(message: string | null): boolean {
  if (!message) return false;
  return /insufficient.?credits|needs? \d+ credit|balance is 0|buy credits|credit\(s\)/i.test(message);
}

export async function GET(req: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return new Response("CRON_SECRET not configured", { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - RETRY_AFTER_MS).toISOString();
  const { data: jobs, error } = await admin
    .from("distribution_jobs")
    .select("id, drop_id, street_date, stores, last_error, updated_at")
    .eq("status", "failed")
    .lt("updated_at", cutoff)
    .order("updated_at", { ascending: true })
    .limit(SCAN_LIMIT);
  if (error) {
    console.error("credit retry scan failed:", error.message);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const creditJobs = (jobs ?? []).filter((j) => isCreditError(j.last_error)).slice(0, BATCH_LIMIT);
  if (creditJobs.length === 0) {
    return NextResponse.json({ ok: true, checked: jobs?.length ?? 0, retried: 0 });
  }

  const { data: drops } = await admin
    .from("drops")
    .select("id, artist_id")
    .in("id", creditJobs.map((j) => j.drop_id));
  const artistById = new Map((drops ?? []).map((d) => [d.id, d.artist_id]));

  let submitted = 0;
  let failed = 0;
  for (const job of creditJobs) {
    const artistId = artistById.get(job.drop_id);
    if (!artistId) continue;
    const result = await submitDropJob({
      admin,
      dropId: job.drop_id,
      artistId,
      streetDateOverride: job.street_date,
      stores: job.stores ?? [],
    });
    if (result.ok) submitted += 1;
    else {
      failed += 1;
      console.error(`credit retry failed for drop ${job.drop_id}:`, result.error);
    }
  }

  return NextResponse.json({
    ok: true,
    checked: jobs?.length ?? 0,
    retried: creditJobs.length,
    submitted,
    failed,
  });
}
