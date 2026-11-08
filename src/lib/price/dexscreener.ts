/**
 * DexScreener adapter (T4 decision 2026-11-06): free, no API key, indexes Robinhood Chain mainnet pairs.
 * Defensive parsing: unknown shapes throw, never produce a fake price. The parser is pure and unit-tested.
 * Chain slug "robinhood" verified 2026-11-06 against live pairs (GET /latest/dex/search → pairs[].chainId === "robinhood").
 * The testnet (46630) has no DexScreener listing: Phase 4B uses PRICE_PROVIDER=mock there (owner decision 2026-11-06, env.ts exception).
 */
import "server-only";
import { MAINNET_CHAIN_ID } from "@/lib/chain/chains";
import type { Market, PriceAdapter } from "@/lib/price/types";

export const DEXSCREENER_BASE = "https://api.dexscreener.com";
export const DEXSCREENER_CHAIN_SLUG: Readonly<Record<number, string>> = { [MAINNET_CHAIN_ID]: "robinhood" };
const SOURCE = "dexscreener";

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

interface PairLike {
  baseToken?: { address?: unknown; symbol?: unknown };
  liquidity?: { usd?: unknown };
  marketCap?: unknown;
  fdv?: unknown;
}

/**
 * Body of /token-pairs/v1/{chain}/{token}: an array of pairs. Keeps pairs whose baseToken is `token`
 * (case-insensitive), picks the highest liquidity.usd, mc = marketCap ?? fdv. No usable pair → dead market.
 */
export function parseDexScreenerPairs(body: unknown, token: string): Market {
  if (!Array.isArray(body)) throw new Error("dexscreener: unexpected body (array expected)");
  const want = token.toLowerCase();
  let best: { mc: number; liq: number; symbol: string | null } | null = null;
  for (const p of body as PairLike[]) {
    if (!p || typeof p !== "object") continue;
    const base = typeof p.baseToken?.address === "string" ? p.baseToken.address.toLowerCase() : null;
    if (base !== want) continue;
    const mc = num(p.marketCap) ?? num(p.fdv);
    if (mc === null) continue;
    const liq = num(p.liquidity?.usd) ?? 0;
    const symbol = typeof p.baseToken?.symbol === "string" && p.baseToken.symbol.trim() ? p.baseToken.symbol.trim().slice(0, 32) : null;
    if (best === null || liq > best.liq) best = { mc, liq, symbol };
  }
  if (best === null) return { mc: null, liq: 0, lastKnownMc: null, source: SOURCE };
  return { mc: best.mc, liq: best.liq, lastKnownMc: best.mc, source: SOURCE, ...(best.symbol ? { symbol: best.symbol } : {}) };
}

export function createDexScreenerAdapter(chainId: number, fetchImpl: typeof fetch = fetch): PriceAdapter {
  const slug = DEXSCREENER_CHAIN_SLUG[chainId];
  if (!slug) throw new Error(`dexscreener: no chain slug for chain id ${chainId}`);
  return {
    name: SOURCE,
    async getMarket(token) {
      const res = await fetchImpl(`${DEXSCREENER_BASE}/token-pairs/v1/${slug}/${encodeURIComponent(token.toLowerCase())}`, {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      if (res.status === 404) return { mc: null, liq: 0, lastKnownMc: null, source: SOURCE };
      if (!res.ok) throw new Error(`dexscreener: HTTP ${res.status}`);
      return parseDexScreenerPairs(await res.json(), token);
    },
  };
}
