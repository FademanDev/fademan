/**
 * CSRF guard for state-changing routes (owner rule R3). Pure.
 * Accept when the request's Origin matches an allowed origin; if Origin is absent, accept
 * `Sec-Fetch-Site: same-origin`, else accept when Host matches an allowed origin's host.
 * Anything else is rejected with code `bad_origin`.
 */

export interface OriginHeaders {
  origin: string | null;
  secFetchSite: string | null;
  host: string | null;
  /** Protocol seen by the server, used only for the Host fallback. */
  forwardedProto?: string | null;
}

export type OriginCheck = { ok: true; via: "origin" | "sec-fetch-site" | "host" } | { ok: false; code: "bad_origin" };

function normalizeOrigin(value: string): string | null {
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

/** Allowed origins from the app URL; in development localhost on any port is also allowed. [ASUMSI] */
export function allowedOrigins(appUrl: string, nodeEnv: string): string[] {
  const list: string[] = [];
  const main = normalizeOrigin(appUrl);
  if (main) list.push(main);
  if (nodeEnv !== "production") list.push("http://localhost", "http://127.0.0.1");
  return list;
}

function originAllowed(origin: string, allowed: readonly string[]): boolean {
  const o = normalizeOrigin(origin);
  if (!o) return false;
  for (const a of allowed) {
    if (o === a) return true;
    // localhost entries allow any port in development
    if ((a === "http://localhost" || a === "http://127.0.0.1") && (o === a || o.startsWith(a + ":"))) return true;
  }
  return false;
}

export function checkOrigin(headers: OriginHeaders, allowed: readonly string[]): OriginCheck {
  if (headers.origin !== null && headers.origin !== "") {
    return originAllowed(headers.origin, allowed) ? { ok: true, via: "origin" } : { ok: false, code: "bad_origin" };
  }
  if (headers.secFetchSite !== null && headers.secFetchSite !== "") {
    return headers.secFetchSite === "same-origin" ? { ok: true, via: "sec-fetch-site" } : { ok: false, code: "bad_origin" };
  }
  if (headers.host) {
    const proto = headers.forwardedProto === "https" ? "https" : headers.forwardedProto === "http" ? "http" : null;
    const candidates = proto ? [`${proto}://${headers.host}`] : [`https://${headers.host}`, `http://${headers.host}`];
    if (candidates.some((c) => originAllowed(c, allowed))) return { ok: true, via: "host" };
  }
  return { ok: false, code: "bad_origin" };
}
