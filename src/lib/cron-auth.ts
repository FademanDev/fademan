/**
 * CRON_SECRET check. Must be the FIRST statement of every /api/cron/* handler, before any
 * database, RPC, or other work (CLAUDE.md security rule #4). Constant-time comparison.
 */
import "server-only";
import { timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { errorResponse } from "@/lib/http";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** Accepts `Authorization: Bearer <secret>` (Vercel Cron) or `x-cron-secret: <secret>` (pg_cron/pg_net). */
export function isCronAuthorized(req: Request): boolean {
  const secret = getEnv().cronSecret;
  const auth = req.headers.get("authorization");
  if (auth && auth.startsWith("Bearer ") && safeEqual(auth.slice(7).trim(), secret)) return true;
  const header = req.headers.get("x-cron-secret");
  if (header && safeEqual(header.trim(), secret)) return true;
  return false;
}

/** Returns a 401 response to send, or null when authorized. */
export function requireCron(req: Request): Response | null {
  return isCronAuthorized(req) ? null : errorResponse(401, "unauthorized", "Unauthorized.");
}
