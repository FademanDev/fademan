/**
 * The ONLY module that talks to pump.fun (ADR-5). Unofficial endpoints, captured in
 * BankkRoll/pumpfun-apis (2026-06-17): host `https://advanced-api-v2.pump.fun`, paths `/callouts`
 * and `/callout/list/{listId}?limit&sortBy&sortOrder`. The capture documents NO response schema and NO
 * per-wallet filter, so everything below the constants is defensive: an unknown shape is an error,
 * never a partial import (PRD AC6.4). Every call is logged with status, latency and shapeValid (NF7).
 *
 * TODO(decision): T6 — confirm the endpoint, whether `listId` is the creator wallet, the auth requirement
 * (the capture recommends a JWT), and the field names, or move to official access.
 */
import "server-only";
import { logger } from "@/lib/log";
import { isBase58Address } from "@/lib/auth/verify";

export const PUMPFUN_API_BASE = "https://advanced-api-v2.pump.fun"; // TODO(decision): T6
/** [ASUMSI] listId = creator wallet address. Unverified against live traffic. */
export const calloutsByCreatorPath = (address: string, limit = 50): string =>
  `/callout/list/${encodeURIComponent(address)}?limit=${limit}&sortBy=createdAt&sortOrder=desc`;
export const calloutByIdPath = (id: string): string => `/callouts/${encodeURIComponent(id)}`; // TODO(decision): T6

export interface Callout {
  id: string;
  creator: string;
  mint: string;
  symbol: string | null;
  /** ISO-8601 UTC */
  createdAt: string;
}

export class PumpfunShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PumpfunShapeError";
  }
}

const str = (o: Record<string, unknown>, keys: string[]): string | null => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
};

function toIso(v: unknown): string | null {
  if (typeof v === "string") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof v === "number" && Number.isFinite(v)) {
    const ms = v > 1e12 ? v : v * 1000; // seconds vs milliseconds
    return new Date(ms).toISOString();
  }
  return null;
}

/** Maps one raw callout object to our shape, or returns null when required fields are missing. Pure. */
export function parseCallout(raw: unknown): Callout | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = str(o, ["id", "_id", "calloutId"]);
  const creator = str(o, ["creator", "creatorAddress", "wallet", "walletAddress", "user", "userId", "address"]);
  const mint = str(o, ["mint", "coinMint", "tokenMint", "coin"]);
  const symbol = str(o, ["symbol", "ticker"]);
  const createdAt = toIso(o.createdAt ?? o.created_at ?? o.timestamp ?? o.created_timestamp);
  if (!id || !creator || !mint || !createdAt) return null;
  if (!isBase58Address(creator) || !isBase58Address(mint)) return null;
  return { id, creator, mint, symbol, createdAt };
}

/** Accepts `{ callouts: [...] }`, `{ data: [...] }`, `{ items: [...] }`, or a bare array. Pure. */
export function parseCalloutList(body: unknown): Callout[] {
  const list = Array.isArray(body)
    ? body
    : body && typeof body === "object"
      ? ((body as Record<string, unknown>).callouts ?? (body as Record<string, unknown>).data ?? (body as Record<string, unknown>).items)
      : null;
  if (!Array.isArray(list)) throw new PumpfunShapeError("callout list: unexpected body");
  const out: Callout[] = [];
  for (const item of list) {
    const c = parseCallout(item);
    if (c === null) throw new PumpfunShapeError("callout list: item with unknown shape");
    out.push(c);
  }
  return out;
}

/** Parse a pasted link. Accepted forms [ASUMSI]: https://pump.fun/callout/<id>, https://pump.fun/callouts/<id>. Pure. */
export function parseCalloutUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (!/^(www\.)?pump\.fun$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/callouts?\/([A-Za-z0-9_-]{6,128})\/?$/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function request(path: string, fetchImpl: typeof fetch): Promise<unknown> {
  const started = Date.now();
  let status = 0;
  let shapeValid = false;
  try {
    const res = await fetchImpl(`${PUMPFUN_API_BASE}${path}`, {
      headers: { accept: "application/json", origin: "https://pump.fun" },
      cache: "no-store",
    });
    status = res.status;
    if (!res.ok) throw new Error(`pump.fun HTTP ${res.status}`);
    const body: unknown = await res.json();
    shapeValid = true;
    return body;
  } finally {
    logger.info("pumpfun.request", { path: path.split("?")[0], status, shapeValid, latency_ms: Date.now() - started });
  }
}

/** Callouts by a creator wallet created at or after `since`. Throws on transport or shape errors (no partial data). */
export async function fetchCallouts(address: string, since: Date, fetchImpl: typeof fetch = fetch): Promise<Callout[]> {
  const body = await request(calloutsByCreatorPath(address), fetchImpl);
  let list: Callout[];
  try {
    list = parseCalloutList(body);
  } catch (err) {
    logger.warn("pumpfun.shape_invalid", { address, err });
    throw err;
  }
  return list.filter((c) => c.creator === address && new Date(c.createdAt).getTime() >= since.getTime());
}

export async function fetchCallout(id: string, fetchImpl: typeof fetch = fetch): Promise<Callout> {
  const body = await request(calloutByIdPath(id), fetchImpl);
  const raw = body && typeof body === "object" && "callout" in (body as object) ? (body as { callout: unknown }).callout : body;
  const c = parseCallout(raw);
  if (!c) throw new PumpfunShapeError("callout: unknown shape");
  return c;
}
