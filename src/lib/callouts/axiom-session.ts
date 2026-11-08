/**
 * Pure helpers for the Axiom session (Plan A). Captured 2026-11-09: refresh = POST {AXIOM_REFRESH_URL} with JSON body
 * {"v":2} and cookie `auth-refresh-token`; the answer sets `auth-access-token` (~15 min) and a ROTATED
 * `auth-refresh-token` (~6 months). Token values are never logged.
 */

export const AXIOM_ACCESS_COOKIE = "auth-access-token";
export const AXIOM_REFRESH_COOKIE = "auth-refresh-token";
/** Refresh when the access token has less than this left. */
export const ACCESS_MIN_REMAINING_MS = 60_000;
/** Assumed access lifetime when the token carries no readable `exp` (observed: 15 min). [ASUMSI] */
export const ACCESS_FALLBACK_TTL_MS = 14 * 60_000;

/** Name → value from Set-Cookie lines (attributes dropped). */
export function cookiesFromSetCookie(lines: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of lines) {
    const first = line.split(";")[0] ?? "";
    const i = first.indexOf("=");
    if (i > 0) out[first.slice(0, i).trim()] = first.slice(i + 1).trim();
  }
  return out;
}

/** `exp` of a JWT as a Date, or null when unreadable. The signature is not checked (we only schedule refreshes). */
export function jwtExpiry(token: string): Date | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
}

/** True when the stored access token can still be used at `now`. */
export function accessUsable(token: string | null, expiresAt: Date | null, now: Date): boolean {
  return token !== null && expiresAt !== null && expiresAt.getTime() - now.getTime() > ACCESS_MIN_REMAINING_MS;
}

export function sessionCookieHeader(access: string, refresh: string): string {
  return `${AXIOM_ACCESS_COOKIE}=${access}; ${AXIOM_REFRESH_COOKIE}=${refresh}`;
}
