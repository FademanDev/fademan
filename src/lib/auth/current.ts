/** Server-side session access for route handlers. */
import "server-only";
import { getEnv } from "@/lib/env";
import { ApiError } from "@/lib/http";
import { MSG } from "@/lib/messages";
import {
  SESSION_COOKIE, createSessionToken, readCookie, serializeCookie, sessionCookieAttrs, verifySessionToken, type SessionPayload,
} from "@/lib/auth/session";

export function getSession(req: Request): SessionPayload | null {
  return verifySessionToken(readCookie(req, SESSION_COOKIE), getEnv().sessionSecret);
}

/** Throws 401 with the canonical message when there is no valid session. */
export function requireSession(req: Request): SessionPayload {
  const s = getSession(req);
  if (!s) throw new ApiError(401, "unauthorized", MSG.auth_required);
  return s;
}

export function sessionSetCookieHeader(address: string): string {
  const env = getEnv();
  return serializeCookie(SESSION_COOKIE, createSessionToken(address, env.sessionSecret), sessionCookieAttrs(env.isProduction));
}

export function sessionClearCookieHeader(): string {
  const env = getEnv();
  return serializeCookie(SESSION_COOKIE, "", { ...sessionCookieAttrs(env.isProduction), maxAge: 0 });
}
