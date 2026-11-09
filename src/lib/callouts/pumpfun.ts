/**
 * pump.fun callouts (brief F6). DORMANT: checked 2026-11-09, every pump.fun frontend API host answers a Cloudflare
 * challenge (403 "Just a moment") to non-browser clients, even from a residential connection. Enable
 * CALLOUT_SOURCES=pumpfun only after a server-side request returns JSON with the session/headers a server can
 * legitimately send. Hard lines: no challenge solving, no browser automation, no spoofed Origin/Referer.
 *
 * Endpoint shape from the BankkRoll/pumpfun-apis capture (2026-06-17), ported from the Phase 2-3 module:
 * `/callout/list/{creatorWallet}?limit&sortBy=createdAt&sortOrder=desc` [ASUMSI] listId = creator wallet.
 * Base URL from env (PUMPFUN_API_BASE), never a literal. Parsing is pure and defensive: unknown shape = error.
 */
import "server-only";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/log";
import { isSolanaAddress } from "@/lib/auth/address";
import type { CalloutSource, ExternalCallout, FetchCalloutsInput } from "@/lib/callouts/types";

export class PumpfunShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PumpfunShapeError";
  }
}

const pick = (o: Record<string, unknown>, keys: string[]): string | null => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
};

function toDate(v: unknown): Date | null {
  if (typeof v === "string") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === "number" && Number.isFinite(v)) return new Date(v > 1e12 ? v : v * 1000);
  return null;
}

/** One raw callout → candidate, or null when required fields are missing. Pure. */
export function parsePumpfunCallout(raw: unknown): ExternalCallout | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = pick(o, ["id", "_id", "calloutId"]);
  const wallet = pick(o, ["creator", "creatorAddress", "wallet", "walletAddress", "user", "address"]);
  const mint = pick(o, ["mint", "coinMint", "tokenMint", "coin"]);
  const postedAt = toDate(o.createdAt ?? o.created_at ?? o.timestamp ?? o.created_timestamp);
  if (!id || !wallet || !mint || !postedAt || !isSolanaAddress(wallet) || !isSolanaAddress(mint)) return null;
  return { ref: id, wallet, token: mint, postedAt, symbolHint: pick(o, ["symbol", "ticker"]) };
}

/** Accepts `{ callouts | data | items: [...] }` or a bare array; any unknown item fails the whole page. Pure. */
export function parsePumpfunList(body: unknown): ExternalCallout[] {
  const o = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  const list = Array.isArray(body) ? body : o ? (o.callouts ?? o.data ?? o.items) : null;
  if (!Array.isArray(list)) throw new PumpfunShapeError("pump.fun: unexpected callout list");
  return list.map((item) => {
    const c = parsePumpfunCallout(item);
    if (!c) throw new PumpfunShapeError("pump.fun: callout with unknown shape");
    return c;
  });
}

export function createPumpfunSource(fetchImpl: typeof fetch = fetch): CalloutSource {
  return {
    name: "pumpfun",
    async fetch(input: FetchCalloutsInput) {
      const base = getEnv().pumpfunApiBase;
      if (!base) throw new Error("pumpfun: PUMPFUN_API_BASE not configured");
      const out: ExternalCallout[] = [];
      for (const wallet of input.wallets) {
        const url = `${base.replace(/\/+$/, "")}/callout/list/${encodeURIComponent(wallet)}?limit=50&sortBy=createdAt&sortOrder=desc`;
        const res = await fetchImpl(url, { headers: { accept: "application/json" }, cache: "no-store" });
        const type = res.headers.get("content-type") ?? "";
        logger.info("pumpfun.request", { status: res.status, json: /json/i.test(type) });
        if (!res.ok || !/json/i.test(type)) throw new Error(`pump.fun refused (HTTP ${res.status}${/json/i.test(type) ? "" : ", non-JSON: possible challenge"})`);
        for (const c of parsePumpfunList(await res.json())) {
          if (c.wallet === wallet && c.postedAt.getTime() >= input.since.getTime()) out.push(c);
        }
      }
      return out;
    },
  };
}
