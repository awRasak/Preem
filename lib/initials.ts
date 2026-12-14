// Initials for the avatar placeholder. Works on whole characters (code points),
// not UTF-16 units, so a name that starts with an emoji doesn't yield a lone
// surrogate: that rendered differently on server and client and broke hydration.
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function initialsFor(name: string): string {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const words = all.filter((part) => LETTER_OR_DIGIT.test(part));
  const parts = words.length > 0 ? words : all;
  if (parts.length === 0) return "?";
  const firstChar = (part: string) =>
    Array.from(part).find((ch) => LETTER_OR_DIGIT.test(ch)) ?? Array.from(part)[0];
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join("").toUpperCase();
  }
  return `${firstChar(parts[0])}${firstChar(parts[parts.length - 1])}`.toUpperCase();
}
