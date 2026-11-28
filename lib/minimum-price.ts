// Platform-wide minimum payable amount, in kobo (₦200).
//
// A uniform floor keeps every published price payable on every gateway rail.
// Enforced in initialize routes, checkout buttons, and both wizards so no
// payable surface can offer less. Update this single constant to change the
// minimum everywhere (messages reference it dynamically).
export const MIN_CHECKOUT_KOBO = 20_000;

/** Naira value of the minimum, for user-facing messages. */
export const MIN_CHECKOUT_NAIRA = MIN_CHECKOUT_KOBO / 100;
