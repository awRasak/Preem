import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushBroadcast } from "@/lib/push";

// Daily cron: sends push notifications for drops published in the last 24h
// that haven't been notified yet. Marks them as notified to avoid duplicates.
export async function GET(req: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return new Response("CRON_SECRET not configured", { status: 500 });
  }
  if (req.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // Find recently published drops that haven't been notified.
  const { data: newDrops } = await admin
    .from("drops")
    .select("id, title, artist:artists!drops_artist_id_fkey(stage_name)")
    .eq("status", "published")
    .gte("created_at", oneDayAgo)
    .is("notified_at", null);

  if (!newDrops || newDrops.length === 0) {
    return NextResponse.json({ ok: true, notified: 0 });
  }

  let totalSent = 0;
  for (const drop of newDrops) {
    const artist = Array.isArray(drop.artist) ? drop.artist[0] : drop.artist;
    const artistName = artist?.stage_name ?? "An artist";
    const sent = await sendPushBroadcast({
      title: `New drop from ${artistName}`,
      body: `"${drop.title}" just dropped on Preem`,
      url: `/drop/${drop.id}`,
      tag: `drop-${drop.id}`,
    });
    totalSent += sent;

    // Mark as notified.
    await admin
      .from("drops")
      .update({ notified_at: new Date().toISOString() })
      .eq("id", drop.id);
  }

  return NextResponse.json({ ok: true, notified: newDrops.length, sent: totalSent });
}
