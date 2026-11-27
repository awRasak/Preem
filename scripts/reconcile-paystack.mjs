#!/usr/bin/env node
// Reconcile Paystack transactions against Preem's database.
//
// Usage:
//   node scripts/reconcile-paystack.mjs --from 2026-10-01 --to 2026-11-27
// Defaults to the last 30 days. Requires .env.local with PAYSTACK_SECRET_KEY
// and SUPABASE_SERVICE_ROLE_KEY.
//
// Prints a summary + lists of (a) Preem references Paystack collected but
// that are missing or still pending in our DB, and (b) non-Preem references
// that hit the same Paystack account (Motoka / other products sharing it).

import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

const args = process.argv.slice(2);
function arg(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
}
const now = new Date();
const defaultFrom = new Date(now.getTime() - 30 * 86400000);
const from = arg("--from") || defaultFrom.toISOString().slice(0, 10);
const to = arg("--to") || now.toISOString().slice(0, 10);

const PAYSTACK = process.env.PAYSTACK_SECRET_KEY;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!PAYSTACK || !SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing PAYSTACK_SECRET_KEY / NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

async function paystackFetch(path) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    headers: { Authorization: `Bearer ${PAYSTACK}` },
  });
  const body = await res.json();
  if (!res.ok || !body.status) throw new Error(body.message || `Paystack ${res.status}`);
  return body;
}

// 1. Pull all successful transactions in the window.
const txs = [];
let page = 1;
while (true) {
  const qs = new URLSearchParams({
    status: "success",
    from: `${from}T00:00:00.000Z`,
    to: `${to}T23:59:59.999Z`,
    perPage: "100",
    page: String(page),
  });
  const body = await paystackFetch(`/transaction?${qs}`);
  const data = body.data || [];
  txs.push(...data);
  if (data.length < 100) break;
  page++;
  if (page > 50) break;
}
console.log(`Paystack successful transactions ${from}..${to}: ${txs.length}`);

// 2. Load Preem reference sets from the DB (ref -> status).
const tables = [
  { name: "purchases", col: "paystack_ref" },
  { name: "show_tickets", col: "paystack_ref" },
  { name: "gifts", col: "paystack_ref" },
  { name: "merch_orders", col: "paystack_ref" },
  { name: "distribution_unlocks", col: "reference" },
];
const refStatus = new Map(); // ref -> { table, status }
for (const t of tables) {
  const refCol = t.col;
  let offset = 0;
  while (true) {
    const url = `${SUPABASE_URL}/rest/v1/${t.name}?select=${refCol},status&${refCol}=not.is.null&limit=1000&offset=${offset}`;
    const res = await fetch(url, {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
    });
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const r of rows) {
      const ref = r[refCol];
      if (ref) refStatus.set(ref, { table: t.name, status: r.status });
    }
    if (rows.length < 1000) break;
    offset += 1000;
  }
}

function isPreemRef(ref) {
  return typeof ref === "string" && (ref.startsWith("preem_") || ref.startsWith("gift_") || ref.startsWith("payout_"));
}

const preemTxs = txs.filter((t) => isPreemRef(t.reference));
const otherTxs = txs.filter((t) => !isPreemRef(t.reference));

// 3. Reconcile Preem refs.
const missing = [];
const pending = [];
const ok = [];
for (const t of preemTxs) {
  const rec = refStatus.get(t.reference);
  if (!rec) missing.push(t);
  else if (rec.status !== "success" && rec.status !== "paid") pending.push({ tx: t, status: rec.status, table: rec.table });
  else ok.push(t);
}

// 4. Print.
console.log("\n--- Preem ---");
console.log(`captured (success/paid in DB): ${ok.length}`);
console.log(`COLLECTED BUT NOT CAPTURED (missing row): ${missing.length}`);
console.log(`collected but still pending in DB: ${pending.length}`);
if (missing.length) {
  console.log("\nMISSING (money in bank, no Preem row):");
  for (const t of missing) console.log(`  ${t.reference}  ₦${(t.amount/100).toFixed(2)}  ${t.paid_at}  ${t.customer?.email || ""}`);
}
if (pending.length) {
  console.log("\nPENDING (row exists but not marked success):");
  for (const p of pending) console.log(`  ${p.tx.reference}  ${p.table}=${p.status}  ₦${(p.tx.amount/100).toFixed(2)}  ${p.tx.paid_at}`);
}

console.log("\n--- Non-Preem (same Paystack account) ---");
console.log(`count: ${otherTxs.length}, total ₦${(otherTxs.reduce((s,t)=>s+t.amount,0)/100).toFixed(2)}`);
const byPrefix = {};
for (const t of otherTxs) {
  const p = (t.reference || "").split("_")[0] || "(none)";
  byPrefix[p] = (byPrefix[p] || 0) + 1;
}
console.log("by reference prefix:", byPrefix);
if (otherTxs.length) {
  console.log("\nSample non-Preem refs:");
  for (const t of otherTxs.slice(0, 20)) console.log(`  ${t.reference}  ₦${(t.amount/100).toFixed(2)}  ${t.paid_at}  ${t.customer?.email || ""}`);
}

console.log(`\nTotal Paystack collected in window: ₦${(txs.reduce((s,t)=>s+t.amount,0)/100).toFixed(2)}`);
