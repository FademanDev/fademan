/**
 * Deterministic mock price source for Phase 1-3 (no network).
 * mc drifts with the hour so calls can settle as right/wrong/void; `setMockMarket` overrides per mint (tests, QA).
 */
import type { Market, PriceAdapter } from "@/lib/price/types";

const overrides = new Map<string, Market>();

export function setMockMarket(mint: string, market: Omit<Market, "source"> | null): void {
  const key = mint.toLowerCase();
  if (market === null) overrides.delete(key);
  else overrides.set(key, { ...market, source: "mock" });
}

export function clearMockMarkets(): void {
  overrides.clear();
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function mockMarketFor(token: string, at: Date): Market {
  const mint = token.toLowerCase(); // one price per token, whatever the address case
  const base = 50_000 + (hash(mint) % 5_000_000); // 50K .. 5.05M USD
  const hour = Math.floor(at.getTime() / 3_600_000);
  const drift = ((hash(`${mint}:${hour}`) % 2001) - 1000) / 10_000; // -10% .. +10%
  const mc = Math.round(base * (1 + drift) * 100) / 100;
  // mock supply of 1B tokens → price = mc / 1e9 (only used to value imported buys)
  return { mc, liq: Math.round(mc * 0.08 * 100) / 100, lastKnownMc: mc, source: "mock", priceUsd: mc / 1_000_000_000 };
}

export const mockPriceAdapter: PriceAdapter = {
  name: "mock",
  async getMarket(mint) {
    return overrides.get(mint.toLowerCase()) ?? mockMarketFor(mint, new Date());
  },
};
