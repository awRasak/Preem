// Curator placement pricing. The curator sets their rate. The artist pays the
// rate plus a Preem markup, and the curator receives the rate in full. Preem
// keeps the markup. The markup is stored on each campaign at booking, so a later
// change to this constant never moves money on an existing campaign.
export const CURATOR_MARKUP_BPS = 2000; // 20% on the curator's rate

export function artistTotalKobo(curatorRateKobo: number): number {
  return Math.round((curatorRateKobo * (10_000 + CURATOR_MARKUP_BPS)) / 10_000);
}

export function preemMarkupKobo(curatorRateKobo: number): number {
  return artistTotalKobo(curatorRateKobo) - curatorRateKobo;
}

export function validCuratorRate(rateKobo: unknown): rateKobo is number {
  return Number.isInteger(rateKobo) && (rateKobo as number) > 0;
}
