#!/usr/bin/env node
// Reconcile Squad transactions against Preem's database.
//
// Usage:
//   node scripts/reconcile-squad.mjs --from 2026-08-01 --to 2026-11-27
// Defaults to the last 30 days. Requires .env.local with SQUAD_SECRET_KEY
// and SUPABASE_SERVICE_ROLE_KEY.
//
// Squad's list endpoint only accepts a one-month window per call and rate-
// limits aggressively, so this walks month by month with a short delay.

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
function arg(name) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; }
const now = new Date();
const defaultFrom = new Date(now.getTime() - 30 * 86400000);
const from = arg("--from") || defaultFrom.toISOString().slice(0, 10);
const to = arg("--to") || now.toISOString().slice(0, 10);

const SQUAD = process.env.SQUAD_SECRET_KEY;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SQUAD || !SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing SQUAD_SECRET_KEY / NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

async function squadFetch(start, end) {
  const url = `https://api-d.squadco.com/transaction?start_date=${start}&end_date=${end}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${SQUAD}` } });
  const body = await res.json();
  if (!res.ok || body.success === false) throw new Error(body.message || `Squad ${res.status}`);
  return body.data || [];
}

// Walk month by month.
function monthsBetween(from, to) {
  const out = [];
  const d = new Date(from + "T00:00:00Z");
  const end = new Date(to + "T00:00:00Z");
  while (d <= end) {
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const start = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const endDay = lastDay < to ? lastDay : to;
    out.push([start, endDay]);
    d.setUTCMonth(d.getUTCMonth() + 1);
    d.setUTCDate(1);
  }
  return out;
}

const txs = [];
for (const [s, e] of monthsBetween(from, to)) {
  try {
    const data = await squadFetch(s, e);
    txs.push(...data);
    console.log(`  ${s}..${e}: ${data.length} transactions`);
  } catch (err) {
    console.error(`  ${s}..${e}: ERROR ${err.message}`);
  }
  await new Promise((r) => setTimeout(r, 1500)); // rate-limit courtesy
}
console.log(`Squad transactions ${from}..${to}: ${txs.length}`);

// Load Preem reference sets from DB.
const tables = [
  { name: "purchases", col: "paystack_ref" },
  { name: "show_tickets", col: "paystack_ref" },
  { name: "gifts", col: "paystack_ref" },
  { name: "merch_orders", col: "paystack_ref" },
  { name: "distribution_unlocks", col: "reference" },
];
const refStatus = new Map();
for (const t of tables) {
  let offset = 0;
  while (true) {
    const url = `${SUPABASE_URL}/rest/v1/${t.name}?select=${t.col},status&${t.col}=not.is.null&limit=1000&offset=${offset}`;
    const res = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const r of rows) {
      const ref = r[t.col];
      if (ref) refStatus.set(ref, { table: t.name, status: r.status });
    }
    if (rows.length < 1000) break;
    offset += 1000;
  }
}

function isPreemRef(ref) {
  return typeof ref === "string" && (ref.startsWith("preem_") || ref.startsWith("gift_") || ref.startsWith("payout_"));
}

const preemTxs = txs.filter((t) => isPreemRef(t.transaction_ref));
const otherTxs = txs.filter((t) => !isPreemRef(t.transaction_ref));

const missing = [], pending = [], ok = [];
for (const t of preemTxs) {
  const rec = refStatus.get(t.transaction_ref);
  if (!rec) missing.push(t);
  else if (rec.status !== "success" && rec.status !== "paid") pending.push({ tx: t, status: rec.status, table: rec.table });
  else ok.push(t);
}

console.log("\n--- Preem ---");
console.log(`captured (success/paid in DB): ${ok.length}`);
console.log(`COLLECTED BUT NOT CAPTURED (missing row): ${missing.length}`);
console.log(`collected but still pending in DB: ${pending.length}`);
if (missing.length) {
  console.log("\nMISSING:");
  for (const t of missing) console.log(`  ${t.transaction_ref}  ₦${(t.transaction_amount/100).toFixed(2)}  ${t.created_at}  ${t.customer_email || t.email || ""}`);
}
if (pending.length) {
  console.log("\nPENDING:");
  for (const p of pending) console.log(`  ${p.tx.transaction_ref}  ${p.table}=${p.status}  ₦${(p.tx.transaction_amount/100).toFixed(2)}`);
}

console.log("\n--- Non-Preem (same Squad account) ---");
console.log(`count: ${otherTxs.length}, total ₦${(otherTxs.reduce((s,t)=>s+t.transaction_amount,0)/100).toFixed(2)}`);
if (otherTxs.length) {
  console.log("Sample:");
  for (const t of otherTxs.slice(0, 20)) console.log(`  ${t.transaction_ref}  ${t.transaction_status}  ₦${(t.transaction_amount/100).toFixed(2)}  ${t.created_at}  ${t.customer_email || t.email || ""}`);
}

const successTxs = txs.filter((t) => String(t.transaction_status).toLowerCase() === "success");
console.log(`\nTotal Squad collected (success only): ₦${(successTxs.reduce((s,t)=>s+t.transaction_amount,0)/100).toFixed(2)} (${successTxs.length} txs)`);
