import type { SupabaseClient } from "@supabase/supabase-js";
import { DISTRIB_PER_TRACK_USD } from "./pricing";
import { formatNaira } from "@/lib/format";

// Internal ledger for the money that pays for distribution. Tunearo has no
// public credit-purchase endpoint (auto top-up is dashboard/card only), so
// Preem cannot debit its Paystack balance into Tunearo. It can, however,
// ring-fence the cash a paid unlock / qualifying drop earned and keep an
// honest balance of the credits that have been bought and spent.
export type DistributionCreditKind =
  | "reserve"
  | "purchase"
  | "spend"
  | "release"
  | "adjustment";

export type DistributionCreditEntry = {
  id: string;
  reference: string;
  kind: DistributionCreditKind;
  cash_kobo: number;
  credits: number;
  drop_id: string | null;
  job_id: string | null;
  note: string | null;
  created_at: string;
};

export type DistributionCreditBalance = {
  available: boolean;
  error?: string;
  cashReservedKobo: number;
  cashSpentKobo: number;
  cashAvailableKobo: number;
  creditsPurchased: number;
  creditsSpent: number;
  creditsAvailable: number;
  entries: DistributionCreditEntry[];
};

export function distributionCostKobo(ngnPerUsd: number, trackCount: number): number {
  return Math.round(ngnPerUsd * DISTRIB_PER_TRACK_USD * 100) * Math.max(trackCount, 1);
}

async function appendEntry(
  admin: SupabaseClient,
  entry: {
    reference: string;
    kind: DistributionCreditKind;
    cash_kobo?: number;
    credits?: number;
    drop_id?: string | null;
    job_id?: string | null;
    note?: string | null;
  },
): Promise<boolean> {
  const { error } = await admin.from("distribution_credit_entries").upsert(
    {
      reference: entry.reference,
      kind: entry.kind,
      cash_kobo: entry.cash_kobo ?? 0,
      credits: entry.credits ?? 0,
      drop_id: entry.drop_id ?? null,
      job_id: entry.job_id ?? null,
      note: entry.note ?? null,
    },
    { onConflict: "reference", ignoreDuplicates: true },
  );
  if (error) {
    // Ledger failures must never break a payment webhook or a submission.
    console.error("distribution credit ledger write failed:", error.message);
    return false;
  }
  return true;
}

// Called when an unlock is paid and again at submit time (so older drops paid
// before the ledger existed get backfilled). The reference is per drop, so a
// drop that qualified by both sales and payment is only reserved once.
export async function reserveDistributionFunds({
  admin,
  dropId,
  source,
  trackCount,
  ngnPerUsd,
}: {
  admin: SupabaseClient;
  dropId: string;
  source: "paid" | "sales";
  trackCount: number;
  ngnPerUsd: number;
}): Promise<boolean> {
  const cash = distributionCostKobo(ngnPerUsd, trackCount);
  return appendEntry(admin, {
    reference: `reserve:${dropId}`,
    kind: "reserve",
    cash_kobo: cash,
    drop_id: dropId,
    note: `${source === "paid" ? "Paid unlock" : "Sales threshold"} · ${trackCount} track(s) · ${formatNaira(cash)}`,
  });
}

// Tunearo credits are consumed on submit. Reference is per job so a retry
// can't spend twice if the process dies after the provider call.
export async function recordDistributionSpend({
  admin,
  dropId,
  jobId,
  trackCount,
}: {
  admin: SupabaseClient;
  dropId: string;
  jobId: string;
  trackCount: number;
}): Promise<boolean> {
  return appendEntry(admin, {
    reference: `spend:${jobId}`,
    kind: "spend",
    credits: -Math.max(trackCount, 1),
    drop_id: dropId,
    job_id: jobId,
    note: `Submitted ${trackCount} track(s) to Tunearo`,
  });
}

// Admin records a dashboard/card purchase (or an auto top-up) here. The
// reference should be the Tunearo payment reference when available.
export async function recordDistributionPurchase({
  admin,
  reference,
  amountKobo,
  credits,
  note = null,
}: {
  admin: SupabaseClient;
  reference: string;
  amountKobo: number;
  credits: number;
  note?: string | null;
}): Promise<boolean> {
  if (!reference.trim() || credits <= 0 || amountKobo < 0) return false;
  return appendEntry(admin, {
    reference: `purchase:${reference.trim()}`,
    kind: "purchase",
    cash_kobo: -Math.round(amountKobo),
    credits: Math.round(credits),
    note: note ?? `Tunearo credit purchase · ${formatNaira(amountKobo)}`,
  });
}

export async function getDistributionCreditBalance(
  admin: SupabaseClient,
): Promise<DistributionCreditBalance> {
  const { data, error } = await admin
    .from("distribution_credit_entries")
    .select("id, reference, kind, cash_kobo, credits, drop_id, job_id, note, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const empty: DistributionCreditBalance = {
    available: !error,
    error: error?.message,
    cashReservedKobo: 0,
    cashSpentKobo: 0,
    cashAvailableKobo: 0,
    creditsPurchased: 0,
    creditsSpent: 0,
    creditsAvailable: 0,
    entries: [],
  };
  if (error) {
    console.error("distribution credit ledger read failed:", error.message);
    return empty;
  }

  const entries = (data ?? []) as DistributionCreditEntry[];
  let cashReservedKobo = 0;
  let cashSpentKobo = 0;
  let creditsPurchased = 0;
  let creditsSpent = 0;
  for (const e of entries) {
    if (e.kind === "reserve") cashReservedKobo += e.cash_kobo;
    if (e.kind === "purchase") {
      cashSpentKobo += Math.abs(e.cash_kobo);
      creditsPurchased += Math.max(e.credits, 0);
    }
    if (e.kind === "release") cashReservedKobo += e.cash_kobo; // negative
    if (e.kind === "spend") creditsSpent += Math.abs(e.credits);
    if (e.kind === "adjustment") {
      if (e.cash_kobo >= 0) cashReservedKobo += e.cash_kobo;
      else cashSpentKobo += Math.abs(e.cash_kobo);
      if (e.credits >= 0) creditsPurchased += e.credits;
      else creditsSpent += Math.abs(e.credits);
    }
  }

  return {
    available: true,
    cashReservedKobo,
    cashSpentKobo,
    cashAvailableKobo: cashReservedKobo - cashSpentKobo,
    creditsPurchased,
    creditsSpent,
    creditsAvailable: creditsPurchased - creditsSpent,
    entries,
  };
}
