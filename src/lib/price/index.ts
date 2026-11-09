/** Price adapter selection (PRICE_PROVIDER) with a short in-memory cache per token (ARCHITECTURE §6.3). */
import "server-only";
import { getEnv } from "@/lib/env";
import { PRICE_CACHE_MS } from "@/lib/rules";
import { mockPriceAdapter } from "@/lib/price/mock";
import { createDexScreenerAdapter } from "@/lib/price/dexscreener";
import type { Market, PriceAdapter } from "@/lib/price/types";

let adapter: PriceAdapter | null = null;
const cache = new Map<string, { at: number; market: Market }>();

export function getPriceAdapter(): PriceAdapter {
  if (adapter) return adapter;
  const env = getEnv();
  adapter = env.priceProvider === "mock" ? mockPriceAdapter : createDexScreenerAdapter(env.solanaCluster);
  return adapter;
}

/** Test hook: inject an adapter and clear the cache. */
export function setPriceAdapterForTest(a: PriceAdapter | null): void {
  adapter = a;
  cache.clear();
}

/** Current market with a PRICE_CACHE_MS cache so one settle run quotes each token once. Keys are exact (base58 is case-sensitive). */
export async function getMarketCached(token: string, now: number = Date.now()): Promise<Market> {
  const key = token.trim();
  const hit = cache.get(key);
  if (hit && now - hit.at < PRICE_CACHE_MS) return hit.market;
  const market = await getPriceAdapter().getMarket(key);
  cache.set(key, { at: now, market });
  return market;
}

export function clearPriceCache(): void {
  cache.clear();
}
