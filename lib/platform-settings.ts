import type { SupabaseClient } from "@supabase/supabase-js";

export type PlatformSettings = {
  dropCommissionBps: number;
  giftCommissionBps: number;
  // Physical merch takes a smaller cut (5%) than music.
  merchCommissionBps: number;
  // Show tickets take a flat 5% platform cut.
  showCommissionBps: number;
  paystackEnabled: boolean;
  monipayEnabled: boolean;
  // International checkout rail (see lib/geo.ts) -- off until real keys.
  squadEnabled: boolean;
  // Naira per US$1 -- display only (USD equivalent next to naira prices).
  // Charging and settlement stay in NGN.
  ngnPerUsd: number;
  // Full registered legal name for C Line (©) / P Line (℗) metadata on releases.
  rightsHolderName: string;
};

// Falls back to today's rates (20% drops, 5% gifts), Paystack-on and
// Squad-off if the singleton row is somehow missing -- keeps payout/checkout
// logic from ever silently computing against undefined instead of a real
// setting. Rights holder defaults to "Preem" until the legal name is set.
const DEFAULT_SETTINGS: PlatformSettings = {
  dropCommissionBps: 2000,
  giftCommissionBps: 500,
  merchCommissionBps: 500,
  showCommissionBps: 500,
  paystackEnabled: true,
  monipayEnabled: false,
  squadEnabled: false,
  ngnPerUsd: 1500,
  rightsHolderName: "Preem",
};

// Short-lived in-process cache: settings are read on nearly every page but
// change maybe once a month, so paying a full Supabase round-trip (~0.3-1.5s
// on the current region) per render is pure waste. 30s staleness is
// invisible to artists/fans; admin saves call invalidatePlatformSettings()
// so the settings screen itself is always exact.
const SETTINGS_TTL_MS = 30_000;
let settingsCache: { data: PlatformSettings; at: number } | null = null;

export function invalidatePlatformSettings() {
  settingsCache = null;
}

export async function getPlatformSettings(
  supabase: SupabaseClient,
): Promise<PlatformSettings> {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL_MS) {
    return settingsCache.data;
  }

  const { data } = await supabase
    .from("platform_settings")
    .select(
      "drop_commission_bps, gift_commission_bps, merch_commission_bps, show_commission_bps, paystack_enabled, monipay_enabled, squad_enabled, ngn_per_usd, rights_holder_name",
    )
    .eq("id", true)
    .maybeSingle();

  if (!data) return DEFAULT_SETTINGS;
  const settings: PlatformSettings = {
    dropCommissionBps: data.drop_commission_bps,
    giftCommissionBps: data.gift_commission_bps,
    // Rows predating 0034 read back null -- same fail-safe as squad_enabled.
    merchCommissionBps: data.merch_commission_bps ?? 500,
    showCommissionBps: data.show_commission_bps ?? 500,
    paystackEnabled: data.paystack_enabled,
    monipayEnabled: data.monipay_enabled,
    // Old rows/databases predating 0033 read back null -- treat missing as
    // off rather than crashing checkout.
    squadEnabled: data.squad_enabled ?? false,
    ngnPerUsd: data.ngn_per_usd,
    rightsHolderName: data.rights_holder_name?.trim() || "Preem",
  };
  settingsCache = { data: settings, at: Date.now() };
  return settings;
}

// amountKobo * (10000 - commissionBps) / 10000, rounded -- the artist's cut
// after the platform's commission (basis points, 1 bps = 0.01%).
export function applyCommission(amountKobo: number, commissionBps: number): number {
  return Math.round((amountKobo * (10000 - commissionBps)) / 10000);
}
