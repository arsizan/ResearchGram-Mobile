/*
 * 6 Dec 2026: ORCID iDs and research profile links, as on the website's
 * profile page (app/profile/ProfileClient.tsx and UI.tsx).
 */

/** "https://orcid.org/0000-…" or "0000-…" → "0000-…" */
export function cleanOrcidId(value: string) {
  return value.trim().replace("https://orcid.org/", "").replace("http://orcid.org/", "");
}

/** Empty is allowed; otherwise four groups of four (the last may end in X). */
export function isValidOrcidId(value: string) {
  if (!value.trim()) return true;
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(cleanOrcidId(value));
}

/** A link typed without http(s):// gets https:// in front. */
export function normalizeUrl(url: string) {
  const clean = url.trim();
  if (!clean) return "";
  if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  return `https://${clean}`;
}
