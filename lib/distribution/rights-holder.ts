// The (C) and (P) line holder shown on streaming platforms. Tunearo rejects a
// single word, so an artist's full legal name (or registered label name) must
// have at least two words. Letters plus common name punctuation only.
const NAME_RE = /^\p{L}[\p{L}\p{M}'’.\- ]*\p{L}$/u;
export const RIGHTS_HOLDER_MAX_LENGTH = 100;

export function normalizeRightsHolderName(input: string | null | undefined): string {
  return (input ?? "").trim().replace(/\s+/g, " ");
}

export function validateRightsHolderName(
  input: string | null | undefined,
): { ok: true; value: string } | { ok: false; error: string } {
  const value = normalizeRightsHolderName(input);
  if (!value) {
    return { ok: false, error: "Enter your full legal name (as on your ID) for streaming credits." };
  }
  if (value.length > RIGHTS_HOLDER_MAX_LENGTH) {
    return { ok: false, error: `Keep it under ${RIGHTS_HOLDER_MAX_LENGTH} characters.` };
  }
  if (value.split(" ").length < 2) {
    return { ok: false, error: "Use your full name — first and last name, at least two words." };
  }
  if (!NAME_RE.test(value)) {
    return { ok: false, error: "Use letters only (apostrophes, dots and hyphens are fine)." };
  }
  return { ok: true, value };
}
