/**
 * DexScreener adapter: free, no API key, indexes Robinhood Chain mainnet pairs under the chain slug `robinhood`
 * (verified 2026-11-06). Defensive parsing: unknown shapes throw, never produce a fake price. Parsers are pure and
 * unit-tested. The testnet has no DexScreener listing: use PRICE_PROVIDER=mock there (env.ts).
 *
 * Address case: DexScreener returns EIP-55 (mixed-case) addresses, the database stores lowercase. Every parser here
 * compares case-insensitively and every map it returns is keyed by the LOWERCASE address.
 */
import "server-only";
import { MAINNET_CHAIN_ID } from "@/lib/chain/chains";
import type { Market, PriceAdapter } from "@/lib/price/types";

export const DEXSCREENER_BASE = "https://api.dexscreener.com";
/** DexScreener chain slug per chain id. Only the mainnet is indexed. */
export const DEXSCREENER_CHAIN_SLUG: Readonly<Record<number, string>> = { [MAINNET_CHAIN_ID]: "robinhood" };

/** Slug for a chain id; throws when DexScreener does not index that chain. */
export function dexScreenerSlug(chainId: number): string {
  const slug = DEXSCREENER_CHAIN_SLUG[chainId];
  if (!slug) throw new Error(`dexscreener: no chain slug for chain id ${chainId}`);
  return slug;
}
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
  pairCreatedAt?: unknown;
}

/**
 * Body of /token-pairs/v1/{chain}/{token}: an array of pairs. Keeps pairs whose baseToken is `token`
 * (case-insensitive), picks the highest liquidity.usd, mc = marketCap ?? fdv. No usable pair → dead market.
 */
export function parseDexScreenerPairs(body: unknown, token: string): Market {
  if (!Array.isArray(body)) throw new Error("dexscreener: unexpected body (array expected)");
  const want = token.trim().toLowerCase();
  let best: { mc: number; liq: number; symbol: string | null; priceUsd: number | null } | null = null;
  for (const p of body as PairLike[]) {
    if (!p || typeof p !== "object") continue;
    const base = typeof p.baseToken?.address === "string" ? p.baseToken.address.trim().toLowerCase() : null;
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

export function createDexScreenerAdapter(chainId: number, fetchImpl: typeof fetch = fetch): PriceAdapter {
  const slug = dexScreenerSlug(chainId);
  return {
    name: SOURCE,
    async getMarket(token) {
      const res = await fetchImpl(`${DEXSCREENER_BASE}/token-pairs/v1/${slug}/${encodeURIComponent(token.trim().toLowerCase())}`, {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      if (res.status === 404) return { mc: null, liq: 0, lastKnownMc: null, source: SOURCE };
      if (!res.ok) throw new Error(`dexscreener: HTTP ${res.status}`);
      return parseDexScreenerPairs(await res.json(), token);
    },
  };
}

/** What the automatic token list needs per mint (docs/PLAN-AUTO-TOKEN-LIST.md §2 step 2). */
export interface TokenMarketSummary {
  /** Liquidity (USD) of the deepest pair where the mint is the base token. */
  liqUsd: number;
  /** Symbol from the deepest pair, trimmed; null when missing. */
  symbol: string | null;
  /** Oldest valid pairCreatedAt (ms) across those pairs; null when no pair reports one. */
  pairCreatedAt: number | null;
}

/** Max mints per /tokens/v1 request (DexScreener API reference). */
export const DEXSCREENER_TOKENS_BATCH = 30;

/**
 * Pure. Body of /tokens/v1/{chain}/{m1,…} or /token-pairs/v1/{chain}/{mint}: an array of pairs. Keeps pairs whose
 * baseToken is one of `mints` (case-insensitive); the result is keyed by lowercase address. Non-array body → throws.
 */
export function summarizeDexScreenerPairs(body: unknown, mints: Iterable<string>): Map<string, TokenMarketSummary> {
  if (!Array.isArray(body)) throw new Error("dexscreener: unexpected body (array expected)");
  const want = new Set([...mints].map((m) => m.trim().toLowerCase()));
  const out = new Map<string, TokenMarketSummary>();
  for (const p of body as PairLike[]) {
    if (!p || typeof p !== "object") continue;
    const base = typeof p.baseToken?.address === "string" ? p.baseToken.address.trim().toLowerCase() : null;
    if (base === null || !want.has(base)) continue;
    const liq = num(p.liquidity?.usd) ?? 0;
    const symbol = typeof p.baseToken?.symbol === "string" && p.baseToken.symbol.trim() ? p.baseToken.symbol.trim() : null;
    const createdRaw = num(p.pairCreatedAt);
    const created = createdRaw !== null && createdRaw > 0 ? createdRaw : null;
    const prev = out.get(base);
    if (!prev) {
      out.set(base, { liqUsd: liq, symbol, pairCreatedAt: created });
      continue;
    }
    const deeper = liq > prev.liqUsd;
    out.set(base, {
      liqUsd: deeper ? liq : prev.liqUsd,
      symbol: deeper ? (symbol ?? prev.symbol) : (prev.symbol ?? symbol),
      pairCreatedAt: created === null ? prev.pairCreatedAt : prev.pairCreatedAt === null ? created : Math.min(prev.pairCreatedAt, created),
    });
  }
  return out;
}

async function getPairsBody(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(url, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`dexscreener: HTTP ${res.status}`);
  return res.json();
}

/**
 * Mainnet market summaries for many tokens: /tokens/v1/{slug} in batches of 30, no API key. Tokens DexScreener does
 * not know are simply absent from the map (keys are lowercase). Any HTTP error throws (the caller fails the whole run).
 */
export async function fetchDexScreenerMarkets(chainId: number, mints: readonly string[], fetchImpl: typeof fetch = fetch): Promise<Map<string, TokenMarketSummary>> {
  const slug = dexScreenerSlug(chainId);
  const unique = [...new Set(mints.map((m) => m.trim().toLowerCase()).filter(Boolean))];
  const out = new Map<string, TokenMarketSummary>();
  for (let i = 0; i < unique.length; i += DEXSCREENER_TOKENS_BATCH) {
    const chunk = unique.slice(i, i + DEXSCREENER_TOKENS_BATCH);
    const body = await getPairsBody(`${DEXSCREENER_BASE}/tokens/v1/${slug}/${chunk.map(encodeURIComponent).join(",")}`, fetchImpl);
    for (const [mint, summary] of summarizeDexScreenerPairs(body, chunk)) out.set(mint, summary);
  }
  return out;
}

/** Every pair of one token (/token-pairs/v1/{slug}/{token}); used to re-check a missing pairCreatedAt. 404 → null. */
export async function fetchDexScreenerTokenPairs(chainId: number, mint: string, fetchImpl: typeof fetch = fetch): Promise<TokenMarketSummary | null> {
  const want = mint.trim().toLowerCase();
  const res = await fetchImpl(`${DEXSCREENER_BASE}/token-pairs/v1/${dexScreenerSlug(chainId)}/${encodeURIComponent(want)}`, { headers: { accept: "application/json" }, cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`dexscreener: HTTP ${res.status}`);
  return summarizeDexScreenerPairs(await res.json(), [want]).get(want) ?? null;
}
