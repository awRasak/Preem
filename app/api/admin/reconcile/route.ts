import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PAYSTACK_BASE = "https://api.paystack.co";

type PaystackTx = {
  reference: string;
  amount: number;
  paid_at: string;
  customer?: { email?: string };
};

function isPreemRef(ref: unknown): boolean {
  return (
    typeof ref === "string" &&
    (ref.startsWith("preem_") || ref.startsWith("gift_") || ref.startsWith("payout_"))
  );
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "PAYSTACK_SECRET_KEY not configured" }, { status: 500 });

  // 30-day window by default.
  const to = new Date();
  const from = new Date(to.getTime() - 30 * 86400000);

  // Fetch all pages.
  const txs: PaystackTx[] = [];
  let page = 1;
  while (true) {
    const res = await fetch(`${PAYSTACK_BASE}/transaction?status=success&from=${from.toISOString()}&to=${to.toISOString()}&perPage=100&page=${page}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const body = (await res.json()) as { status: boolean; message?: string; data?: PaystackTx[] };
    if (!res.ok || !body.status) {
      return NextResponse.json({ error: body.message || "Paystack error" }, { status: 502 });
    }
    const data = body.data || [];
    txs.push(...data);
    if (data.length < 100) break;
    page++;
    if (page > 20) break;
  }

  // Load Preem reference sets. Distribution unlocks rotate their
  // reference on re-initialize, so a payment can land under a retired
  // reference stored in `previous_references` -- both the live and the
  // retired refs must resolve to the same row's status (0042).
  const tables = [
    { name: "purchases", col: "paystack_ref", extra: null },
    { name: "show_tickets", col: "paystack_ref", extra: null },
    { name: "gifts", col: "paystack_ref", extra: null },
    { name: "merch_orders", col: "paystack_ref", extra: null },
    { name: "distribution_unlocks", col: "reference", extra: "previous_references" },
  ];
  const refStatus = new Map<string, { table: string; status: string }>();
  for (const t of tables) {
    const select = t.extra ? `${t.col},status,${t.extra}` : `${t.col},status`;
    let offset = 0;
    while (true) {
      const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${t.name}?select=${select}&${t.col}=not.is.null&limit=1000&offset=${offset}`;
      const r = await fetch(url, {
        headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
      });
      const rows = await r.json();
      if (!Array.isArray(rows) || rows.length === 0) break;
      for (const row of rows) {
        const ref = row[t.col];
        if (ref) refStatus.set(ref, { table: t.name, status: row.status });
        if (Array.isArray(row.previous_references)) {
          for (const old of row.previous_references) {
            if (old) refStatus.set(old, { table: t.name, status: row.status });
          }
        }
      }
      if (rows.length < 1000) break;
      offset += 1000;
    }
  }

  const preemTxs = txs.filter((t) => isPreemRef(t.reference));
  const otherTxs = txs.filter((t) => !isPreemRef(t.reference));

  const missing: { reference: string; amount: number; paidAt: string; email?: string }[] = [];
  const pending: { reference: string; table: string; status: string; amount: number; paidAt: string }[] = [];
  let captured = 0;
  for (const t of preemTxs) {
    const rec = refStatus.get(t.reference);
    if (!rec) missing.push({ reference: t.reference, amount: t.amount / 100, paidAt: t.paid_at, email: t.customer?.email });
    else if (rec.status !== "success" && rec.status !== "paid") pending.push({ reference: t.reference, table: rec.table, status: rec.status, amount: t.amount / 100, paidAt: t.paid_at });
    else captured++;
  }

  return NextResponse.json({
    window: { from: from.toISOString(), to: to.toISOString() },
    summary: {
      totalPaystack: txs.length,
      preem: preemTxs.length,
      nonPreem: otherTxs.length,
      captured,
      missing: missing.length,
      pending: pending.length,
      totalCollected: txs.reduce((s, t) => s + (t.amount || 0), 0) / 100,
      nonPreemTotal: otherTxs.reduce((s, t) => s + (t.amount || 0), 0) / 100,
    },
    missing,
    pending,
    nonPreemSample: otherTxs.slice(0, 20).map((t) => ({ reference: t.reference, amount: t.amount / 100, paidAt: t.paid_at, email: t.customer?.email })),
  });
}
