// Paid promotion campaign rules, shared by the builder and the API route.
export const MIN_CAMPAIGN_BUDGET_NAIRA = 5_000;
export const MAX_CAMPAIGN_BUDGET_NAIRA = 1_000_000;
export const MIN_CAMPAIGN_DAYS = 1;
export const MAX_CAMPAIGN_DAYS = 30;
export const HEADLINE_MAX_LENGTH = 120;

export function validateCampaignInput(input: {
  budgetNaira: number;
  durationDays: number;
  headline: string;
}): { ok: true; budgetKobo: number; durationDays: number; headline: string } | { ok: false; error: string } {
  const headline = input.headline.trim().replace(/\s+/g, " ");
  if (!headline) {
    return { ok: false, error: "Add a headline for the ad." };
  }
  if (headline.length > HEADLINE_MAX_LENGTH) {
    return { ok: false, error: `Keep the headline under ${HEADLINE_MAX_LENGTH} characters.` };
  }
  if (!Number.isInteger(input.budgetNaira) || input.budgetNaira < MIN_CAMPAIGN_BUDGET_NAIRA) {
    return { ok: false, error: `The budget must be at least ₦${MIN_CAMPAIGN_BUDGET_NAIRA.toLocaleString("en-NG")}.` };
  }
  if (input.budgetNaira > MAX_CAMPAIGN_BUDGET_NAIRA) {
    return { ok: false, error: `The budget can be at most ₦${MAX_CAMPAIGN_BUDGET_NAIRA.toLocaleString("en-NG")}.` };
  }
  if (
    !Number.isInteger(input.durationDays) ||
    input.durationDays < MIN_CAMPAIGN_DAYS ||
    input.durationDays > MAX_CAMPAIGN_DAYS
  ) {
    return { ok: false, error: `Run the campaign for ${MIN_CAMPAIGN_DAYS} to ${MAX_CAMPAIGN_DAYS} days.` };
  }
  return { ok: true, budgetKobo: input.budgetNaira * 100, durationDays: input.durationDays, headline };
}
