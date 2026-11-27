import { createAdminClient } from "@/lib/supabase/admin";
import { TransactionsTable, type Transaction } from "../../TransactionsTable";

export const revalidate = 0;

type PurchaseRow = {
  fan_email: string;
  amount_kobo: number;
  paystack_ref: string;
  status: string;
  created_at: string;
  drops: { title: string } | { title: string }[] | null;
};

type TicketRow = {
  fan_email: string;
  amount_kobo: number;
  paystack_ref: string;
  status: string;
  created_at: string;
  shows: { title: string } | { title: string }[] | null;
};

type GiftRow = {
  fan_email: string;
  amount_kobo: number;
  paystack_ref: string;
  status: string;
  created_at: string;
  artists: { stage_name: string } | { stage_name: string }[] | null;
};

type MerchRow = {
  fan_email: string;
  amount_kobo: number;
  paystack_ref: string;
  status: string;
  created_at: string;
  merch_items: { title: string } | { title: string }[] | null;
};

type UnlockRow = {
  amount_kobo: number;
  reference: string;
  status: string;
  created_at: string;
  drops: { title: string } | { title: string }[] | null;
};

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

export default async function AdminTransactionsPage() {
  const supabase = createAdminClient();

  const [
    { data: purchases },
    { data: tickets },
    { data: gifts },
    { data: merch },
    { data: unlocks },
  ] = await Promise.all([
    supabase
      .from("purchases")
      .select("fan_email, amount_kobo, paystack_ref, status, created_at, drops(title)")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("show_tickets")
      .select("fan_email, amount_kobo, paystack_ref, status, created_at, shows(title)")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("gifts")
      .select("fan_email, amount_kobo, paystack_ref, status, created_at, artists(stage_name)")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("merch_orders")
      .select("fan_email, amount_kobo, paystack_ref, status, created_at, merch_items(title)")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("distribution_unlocks")
      .select("amount_kobo, reference, status, created_at, drops(title)")
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  const transactions: Transaction[] = [];

  for (const p of (purchases ?? []) as PurchaseRow[]) {
    transactions.push({
      type: "purchase",
      fanEmail: p.fan_email,
      title: one(p.drops)?.title ?? "Drop purchase",
      amountKobo: p.amount_kobo,
      status: p.status,
      ref: p.paystack_ref,
      createdAt: p.created_at,
    });
  }
  for (const t of (tickets ?? []) as TicketRow[]) {
    transactions.push({
      type: "ticket",
      fanEmail: t.fan_email,
      title: one(t.shows)?.title ?? "Show ticket",
      amountKobo: t.amount_kobo,
      status: t.status,
      ref: t.paystack_ref,
      createdAt: t.created_at,
    });
  }
  for (const g of (gifts ?? []) as GiftRow[]) {
    transactions.push({
      type: "gift",
      fanEmail: g.fan_email,
      title: `Gift to ${one(g.artists)?.stage_name ?? "artist"}`,
      amountKobo: g.amount_kobo,
      status: g.status,
      ref: g.paystack_ref,
      createdAt: g.created_at,
    });
  }
  for (const m of (merch ?? []) as MerchRow[]) {
    transactions.push({
      type: "merch",
      fanEmail: m.fan_email,
      title: one(m.merch_items)?.title ?? "Merch order",
      amountKobo: m.amount_kobo,
      status: m.status,
      ref: m.paystack_ref,
      createdAt: m.created_at,
    });
  }
  for (const u of (unlocks ?? []) as UnlockRow[]) {
    transactions.push({
      type: "unlock",
      fanEmail: "artist",
      title: `Distribution unlock — ${one(u.drops)?.title ?? "drop"}`,
      amountKobo: u.amount_kobo,
      status: u.status === "paid" ? "success" : u.status,
      ref: u.reference,
      createdAt: u.created_at,
    });
  }

  transactions.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  const counts = {
    success: transactions.filter((t) => t.status === "success" || t.status === "paid").length,
    pending: transactions.filter((t) => t.status === "pending").length,
    failed: transactions.filter((t) => t.status === "failed").length,
  };

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
      <h1 className="mb-1 text-xl font-bold">Transactions</h1>
      <p className="mb-6 text-xs leading-relaxed text-muted">
        {transactions.length} total across all products · {counts.success} paid ·{" "}
        {counts.pending} pending · {counts.failed} failed. Abandoned checkouts
        (pending over 24h) auto-fail on the daily janitor run.
      </p>
      <TransactionsTable transactions={transactions} />
    </main>
  );
}
