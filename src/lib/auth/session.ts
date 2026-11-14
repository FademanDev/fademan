/**
 * Session cookie: payload { address, iat, exp } + HMAC-SHA256 with SESSION_SECRET (ADR-6, owner rule R3).
 * Token functions are pure (secret passed in) so they can be unit-tested; cookie helpers are server-only.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { SESSION_TTL_DAYS } from "@/lib/rules";

export const SESSION_COOKIE = "fademan_session";
/** Session addresses are lowercase EVM addresses. A cookie minted by the Solana edition (base58) is refused. */
const SESSION_ADDRESS_RE = /^0x[0-9a-f]{40}$/;

export interface SessionPayload {
  address: string;
  /** seconds since epoch */
  iat: number;
  exp: number;
}

const b64url = (buf: Buffer | string): string => Buffer.from(buf).toString("base64url");

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function createSessionToken(address: string, secret: string, now: Date = new Date()): string {
  const iat = Math.floor(now.getTime() / 1000);
  const payload: SessionPayload = { address, iat, exp: iat + SESSION_TTL_DAYS * 86_400 };
  const data = b64url(JSON.stringify(payload));
  return `${data}.${sign(data, secret)}`;
}

/** Returns the payload when the signature is valid, not expired, and the address is a lowercase 0x address; null otherwise. Never throws. */
export function verifySessionToken(token: string | undefined | null, secret: string, now: Date = new Date()): SessionPayload | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(data, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Partial<SessionPayload>;
    if (typeof payload.address !== "string" || typeof payload.iat !== "number" || typeof payload.exp !== "number") return null;
    if (payload.exp <= Math.floor(now.getTime() / 1000)) return null;
    if (!SESSION_ADDRESS_RE.test(payload.address)) return null;
    return { address: payload.address, iat: payload.iat, exp: payload.exp };
  } catch {
    return null;
  }
}

export interface CookieAttrs {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

export function sessionCookieAttrs(isProduction: boolean): CookieAttrs {
  return { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/", maxAge: SESSION_TTL_DAYS * 86_400 };
}

/** Serialize a Set-Cookie header value. */
export function serializeCookie(name: string, value: string, attrs: CookieAttrs & { maxAge: number }): string {
  const parts = [`${name}=${value}`, `Path=${attrs.path}`, `Max-Age=${attrs.maxAge}`, `SameSite=Lax`, "HttpOnly"];
  if (attrs.secure) parts.push("Secure");
  return parts.join("; ");
}

/** Read the session cookie value from a Request's Cookie header (no Next.js dependency, testable). */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}
