/**
 * Route handler helpers: typed errors, JSON responses `{ error: { code, message } }`,
 * client IP, and the same-origin guard. Server only.
 */
import "server-only";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/log";
import { MSG } from "@/lib/messages";
import { allowedOrigins, checkOrigin } from "@/lib/origin-guard";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function json<T>(data: T, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(init.headers ?? {}) },
  });
}

export function errorResponse(status: number, code: string, message: string, extra?: Record<string, unknown>): Response {
  return json({ error: { code, message, ...(extra ?? {}) } }, { status });
}

/** Wrap a handler: ApiError → its status; anything else → 500 with the generic message, logged without secrets. */
export function handle(fn: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err.status, err.code, err.message, err.extra);
      logger.error("api.unhandled", { path: new URL(req.url).pathname, err });
      return errorResponse(500, "internal", MSG.generic);
    }
  };
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/** Owner rule R3: every state-changing non-cron route calls this first. Throws 403 on mismatch. */
export function requireSameOrigin(req: Request): void {
  const env = getEnv();
  const check = checkOrigin(
    {
      origin: req.headers.get("origin"),
      secFetchSite: req.headers.get("sec-fetch-site"),
      host: req.headers.get("x-forwarded-host") ?? req.headers.get("host"),
      forwardedProto: req.headers.get("x-forwarded-proto"),
    },
    allowedOrigins(env.appUrl, env.nodeEnv),
  );
  if (!check.ok) throw new ApiError(403, check.code, MSG.bad_origin);
}

/** Parse a JSON body or throw 400. */
export async function readJson<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "bad_json", "Request body must be JSON.");
  }
}
