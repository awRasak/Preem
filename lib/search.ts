// Shared, diacritic-insensitive, tokenized search helpers. "Full-text" here
// means every whitespace-separated query token must match somewhere in the
// haystack (so "lagos burna" matches a show in Lagos by Burna), and accents
// are folded so "kuti" matches "Kútì".
export function normalizeSearch(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function searchTokens(q: string): string[] {
  return normalizeSearch(q).split(/\s+/).filter(Boolean);
}

// True when every token in `q` appears as a substring of `haystack`.
export function matchesQuery(haystack: string, q: string): boolean {
  const tokens = searchTokens(q);
  if (tokens.length === 0) return true;
  const hay = normalizeSearch(haystack);
  return tokens.every((t) => hay.includes(t));
}

// Convenience for multi-field rows: builds one haystack from the given fields.
export function rowMatchesQuery(fields: Array<string | null | undefined>, q: string): boolean {
  return matchesQuery(fields.filter(Boolean).join(" "), q);
}
