/**
 * Solana Tracker adapter. TODO(decision): T4 — provider not final; endpoint and shape must be verified
 * against the provider docs before Phase 4. Defensive parsing: unknown shapes throw, never produce a fake price.
 */
import "server-only";
import type { Market, PriceAdapter } from "@/lib/price/types";

const BASE = "https://data.solanatracker.io";

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Extracts mc/liq from the token endpoint shape `{ pools: [{ marketCap: { usd }, liquidity: { usd } }] }`. */
export function parseSolanaTrackerToken(body: unknown): Market {
  if (!body || typeof body !== "object") throw new Error("solana-tracker: unexpected body");
  const pools = (body as { pools?: unknown }).pools;
  if (!Array.isArray(pools)) throw new Error("solana-tracker: pools missing");
  let best: { mc: number; liq: number } | null = null;
  for (const p of pools) {
    if (!p || typeof p !== "object") continue;
    const mc = num((p as { marketCap?: { usd?: unknown } }).marketCap?.usd);
    const liq = num((p as { liquidity?: { usd?: unknown } }).liquidity?.usd);
    if (mc === null || liq === null) continue;
    if (best === null || liq > best.liq) best = { mc, liq };
  }
  if (best === null) return { mc: null, liq: 0, lastKnownMc: null, source: "solana-tracker" };
  return { mc: best.mc, liq: best.liq, lastKnownMc: best.mc, source: "solana-tracker" };
}

export function createSolanaTrackerAdapter(apiKey: string, fetchImpl: typeof fetch = fetch): PriceAdapter {
  return {
    name: "solana-tracker",
    async getMarket(mint) {
      const res = await fetchImpl(`${BASE}/tokens/${encodeURIComponent(mint)}`, {
        headers: { "x-api-key": apiKey, accept: "application/json" },
        cache: "no-store",
      });
      if (res.status === 404) return { mc: null, liq: 0, lastKnownMc: null, source: "solana-tracker" };
      if (!res.ok) throw new Error(`solana-tracker: HTTP ${res.status}`);
      return parseSolanaTrackerToken(await res.json());
    },
    // getMarketAt: not implemented until T4 confirms a historical endpoint; callers fall back to price at import.
  };
}
