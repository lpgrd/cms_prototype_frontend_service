/**
 * The in-app path to go to after sign-in, or null when `next` is missing or would leave this site.
 *
 * `startsWith("/")` alone is not enough: `//evil.com` and `/\evil.com` are read by browsers as other sites.
 * So the value is resolved against our own origin and only kept if it stays here.
 */
export function safeNextPath(next: string | null | undefined, origin: string): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  // Control characters (tabs, newlines) are stripped by URL parsers and can hide a second slash.
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const path = `${url.pathname}${url.search}${url.hash}`;
  return path === "/" ? null : path;
}
