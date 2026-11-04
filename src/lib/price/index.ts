/** Price adapter selection (PRICE_PROVIDER) with a short in-memory cache per mint (ARCHITECTURE §6.3). */
import "server-only";
import { getEnv } from "@/lib/env";
import { PRICE_CACHE_MS } from "@/lib/rules";
import { mockPriceAdapter } from "@/lib/price/mock";
import { createSolanaTrackerAdapter } from "@/lib/price/solana-tracker";
import type { Market, PriceAdapter } from "@/lib/price/types";

let adapter: PriceAdapter | null = null;
const cache = new Map<string, { at: number; market: Market }>();

export function getPriceAdapter(): PriceAdapter {
  if (adapter) return adapter;
  const env = getEnv();
  adapter = env.priceProvider === "mock" ? mockPriceAdapter : createSolanaTrackerAdapter(env.priceApiKey as string);
  return adapter;
}

/** Current market with a PRICE_CACHE_MS cache so one settle run quotes each mint once. */
export async function getMarketCached(mint: string, now: number = Date.now()): Promise<Market> {
  const hit = cache.get(mint);
  if (hit && now - hit.at < PRICE_CACHE_MS) return hit.market;
  const market = await getPriceAdapter().getMarket(mint);
  cache.set(mint, { at: now, market });
  return market;
}

/** Market at a past time when the adapter supports it; otherwise the current market, flagged with ":at-import". [ASUMSI] */
export async function getMarketAtOrNow(mint: string, at: Date): Promise<Market> {
  const a = getPriceAdapter();
  if (a.getMarketAt) {
    const m = await a.getMarketAt(mint, at);
    if (m) return m;
  }
  const now = await getMarketCached(mint);
  return { ...now, source: `${now.source}:at-import` };
}

export function clearPriceCache(): void {
  cache.clear();
}
