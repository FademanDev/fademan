/**
 * DexScreener adapter: free, no API key, indexes Solana mainnet pairs (pump.fun bonding-curve and graduated pools
 * included). Defensive parsing: unknown shapes throw, never produce a fake price. The parser is pure and unit-tested.
 * Devnet has no DexScreener listing: use PRICE_PROVIDER=mock there (env.ts).
 */
import "server-only";
import type { SolanaCluster } from "@/lib/env-types";
import type { Market, PriceAdapter } from "@/lib/price/types";

export const DEXSCREENER_BASE = "https://api.dexscreener.com";
export const DEXSCREENER_CHAIN_SLUG: Readonly<Partial<Record<SolanaCluster, string>>> = { "mainnet-beta": "solana" };
const SOURCE = "dexscreener";

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

interface PairLike {
  baseToken?: { address?: unknown; symbol?: unknown };
  priceUsd?: unknown;
  liquidity?: { usd?: unknown };
  marketCap?: unknown;
  fdv?: unknown;
}

/**
 * Body of /token-pairs/v1/{chain}/{token}: an array of pairs. Keeps pairs whose baseToken is `token`
 * (exact match: base58 is case-sensitive), picks the highest liquidity.usd, mc = marketCap ?? fdv. No usable pair → dead market.
 */
export function parseDexScreenerPairs(body: unknown, token: string): Market {
  if (!Array.isArray(body)) throw new Error("dexscreener: unexpected body (array expected)");
  const want = token.trim();
  let best: { mc: number; liq: number; symbol: string | null; priceUsd: number | null } | null = null;
  for (const p of body as PairLike[]) {
    if (!p || typeof p !== "object") continue;
    const base = typeof p.baseToken?.address === "string" ? p.baseToken.address.trim() : null;
    if (base !== want) continue;
    const mc = num(p.marketCap) ?? num(p.fdv);
    if (mc === null) continue;
    const liq = num(p.liquidity?.usd) ?? 0;
    const symbol = typeof p.baseToken?.symbol === "string" && p.baseToken.symbol.trim() ? p.baseToken.symbol.trim().slice(0, 32) : null;
    const priceNum = typeof p.priceUsd === "string" ? Number(p.priceUsd) : num(p.priceUsd);
    const priceUsd = priceNum !== null && Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null;
    if (best === null || liq > best.liq) best = { mc, liq, symbol, priceUsd };
  }
  if (best === null) return { mc: null, liq: 0, lastKnownMc: null, source: SOURCE };
  return { mc: best.mc, liq: best.liq, lastKnownMc: best.mc, source: SOURCE, ...(best.symbol ? { symbol: best.symbol } : {}), ...(best.priceUsd !== null ? { priceUsd: best.priceUsd } : {}) };
}

export function createDexScreenerAdapter(cluster: SolanaCluster, fetchImpl: typeof fetch = fetch): PriceAdapter {
  const slug = DEXSCREENER_CHAIN_SLUG[cluster];
  if (!slug) throw new Error(`dexscreener: no listing for cluster ${cluster}`);
  return {
    name: SOURCE,
    async getMarket(token) {
      const res = await fetchImpl(`${DEXSCREENER_BASE}/token-pairs/v1/${slug}/${encodeURIComponent(token.trim())}`, {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      if (res.status === 404) return { mc: null, liq: 0, lastKnownMc: null, source: SOURCE };
      if (!res.ok) throw new Error(`dexscreener: HTTP ${res.status}`);
      return parseDexScreenerPairs(await res.json(), token);
    },
  };
}
