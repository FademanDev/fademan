import { afterEach, describe, expect, it, vi } from "vitest";
import { DEXSCREENER_BASE, createDexScreenerAdapter, parseDexScreenerPairs } from "@/lib/price/dexscreener";
import { getMarketCached, setPriceAdapterForTest } from "@/lib/price";
import { addr } from "./helpers/solana";

const TOKEN = addr(11);
const OTHER = addr(12);
const pair = (base: string, liq: number | undefined, mc: number | undefined, fdv?: number, priceUsd?: string) => ({
  chainId: "solana", dexId: "pumpswap", baseToken: { address: base }, quoteToken: { address: OTHER },
  liquidity: liq === undefined ? undefined : { usd: liq }, marketCap: mc, fdv, priceUsd,
});

describe("parseDexScreenerPairs", () => {
  it("picks the deepest pair where our mint is the base (exact case); mc = marketCap", () => {
    const m = parseDexScreenerPairs([pair(TOKEN, 12_000, 1_200_000), pair(TOKEN, 80_000, 1_100_000), pair(OTHER, 999_999, 5)], TOKEN);
    expect(m).toEqual({ mc: 1_100_000, liq: 80_000, lastKnownMc: 1_100_000, source: "dexscreener" });
    expect(parseDexScreenerPairs([pair(TOKEN.toLowerCase(), 80_000, 1_100_000)], TOKEN).mc).toBeNull(); // base58 is case-sensitive
  });
  it("falls back to fdv when marketCap is missing; missing liquidity counts as 0", () => {
    expect(parseDexScreenerPairs([pair(TOKEN, undefined, undefined, 420_000)], TOKEN)).toEqual({ mc: 420_000, liq: 0, lastKnownMc: 420_000, source: "dexscreener" });
  });
  it("carries the symbol and the USD price (used to value imported buys)", () => {
    const p = { ...pair(TOKEN, 50_000, 900_000, undefined, "0.00090"), baseToken: { address: TOKEN, symbol: " FROG " } };
    const m = parseDexScreenerPairs([p], TOKEN);
    expect(m.symbol).toBe("FROG");
    expect(m.priceUsd).toBeCloseTo(0.0009);
    expect(parseDexScreenerPairs([pair(TOKEN, 1, 1, undefined, "nope")], TOKEN).priceUsd).toBeUndefined();
  });
  it("no usable pair → dead market; non-array → throws", () => {
    expect(parseDexScreenerPairs([], TOKEN)).toEqual({ mc: null, liq: 0, lastKnownMc: null, source: "dexscreener" });
    expect(parseDexScreenerPairs([pair(OTHER, 1, 1)], TOKEN).mc).toBeNull();
    expect(parseDexScreenerPairs([{ baseToken: { address: TOKEN }, marketCap: "1e6" }], TOKEN).mc).toBeNull();
    expect(() => parseDexScreenerPairs({}, TOKEN)).toThrow(/array expected/);
    expect(() => parseDexScreenerPairs(null, TOKEN)).toThrow();
  });
});

describe("createDexScreenerAdapter", () => {
  it("calls /token-pairs/v1/solana/<mint as given> without an API key", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`${DEXSCREENER_BASE}/token-pairs/v1/solana/${TOKEN}`);
      return new Response(JSON.stringify([pair(TOKEN, 50_000, 900_000)]), { status: 200, headers: { "content-type": "application/json" } });
    });
    const a = createDexScreenerAdapter("mainnet-beta", fetchImpl as unknown as typeof fetch);
    expect(a.name).toBe("dexscreener");
    expect((await a.getMarket(TOKEN)).mc).toBe(900_000);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.stringify(init.headers)).not.toMatch(/api-key/i);
  });
  it("404 → dead market, 500 → throws, devnet → no listing", async () => {
    const r404 = createDexScreenerAdapter("mainnet-beta", (async () => new Response("", { status: 404 })) as unknown as typeof fetch);
    expect((await r404.getMarket(TOKEN)).mc).toBeNull();
    const r500 = createDexScreenerAdapter("mainnet-beta", (async () => new Response("", { status: 500 })) as unknown as typeof fetch);
    await expect(r500.getMarket(TOKEN)).rejects.toThrow(/HTTP 500/);
    expect(() => createDexScreenerAdapter("devnet")).toThrow(/no listing/);
  });
});

describe("getMarketCached", () => {
  afterEach(() => setPriceAdapterForTest(null));
  it("caches per exact mint (trimmed), never lowercased", async () => {
    const getMarket = vi.fn(async () => ({ mc: 1, liq: 1, lastKnownMc: 1, source: "test" }));
    setPriceAdapterForTest({ name: "test", getMarket });
    await getMarketCached(TOKEN, 1000);
    await getMarketCached(` ${TOKEN} `, 1001);
    expect(getMarket).toHaveBeenCalledTimes(1);
    expect(getMarket).toHaveBeenCalledWith(TOKEN);
  });
});
