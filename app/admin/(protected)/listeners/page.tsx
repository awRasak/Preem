import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ListenersTable, type AdminListener } from "../../ListenersTable";

export const revalidate = 0;

export default async function AdminListenersPage() {
  const supabase = await createClient();

  const { data: successPurchases } = await supabase
    .from("purchases")
    .select("fan_name, fan_phone, fan_email, amount_kobo, purchased_at, created_at")
    .eq("status", "success")
    .order("created_at", { ascending: false })
    .limit(2000);

  // One row per fan phone: purchase count, total spend, and the latest
  // name/email/last-purchase seen (rows arrive newest-first).
  const byPhone = new Map<string, AdminListener>();
  for (const p of successPurchases ?? []) {
    const existing = byPhone.get(p.fan_phone);
    if (existing) {
      existing.purchaseCount += 1;
      existing.totalSpentKobo += p.amount_kobo;
    } else {
      byPhone.set(p.fan_phone, {
        fanPhone: p.fan_phone,
        fanName: p.fan_name,
        fanEmail: p.fan_email,
        purchaseCount: 1,
        totalSpentKobo: p.amount_kobo,
        lastPurchaseAt: p.purchased_at ?? p.created_at,
        streamCount: 0,
      });
    }
  }

  // Streams are logged per fan identity (phone session or account email), so
  // map each play back to a listener phone, then count per listener.
  const phoneByEmail = new Map<string, string>();
  for (const l of byPhone.values()) {
    if (l.fanEmail) phoneByEmail.set(l.fanEmail.toLowerCase(), l.fanPhone);
  }
  const { data: plays } = await createAdminClient()
    .from("track_plays")
    .select("fan_phone, fan_email")
    .limit(100000);
  const streamsByPhone = new Map<string, number>();
  let totalStreams = 0;
  for (const play of plays ?? []) {
    totalStreams += 1;
    const phone =
      play.fan_phone ??
      (play.fan_email ? phoneByEmail.get(play.fan_email.toLowerCase()) : undefined);
    if (phone) streamsByPhone.set(phone, (streamsByPhone.get(phone) ?? 0) + 1);
  }

  const listeners = [...byPhone.values()]
    .map((l) => ({ ...l, streamCount: streamsByPhone.get(l.fanPhone) ?? 0 }))
    .sort((a, b) => b.totalSpentKobo - a.totalSpentKobo);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
      <h1 className="mb-1 text-xl font-bold">Listeners ({listeners.length})</h1>
      <p className="mb-6 text-xs text-muted">
        {totalStreams.toLocaleString("en-NG")} total stream{totalStreams === 1 ? "" : "s"} · a stream is logged each time a paying listener starts a track
      </p>
      <ListenersTable listeners={listeners} />
    </main>
  );
}
