import { afterEach, describe, expect, it, vi } from "vitest";
import { DEXSCREENER_BASE, createDexScreenerAdapter, parseDexScreenerPairs } from "@/lib/price/dexscreener";
import { getMarketCached, setPriceAdapterForTest } from "@/lib/price";

const TOKEN = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const pair = (base: string, liq: number | undefined, mc: number | undefined, fdv?: number) => ({
  chainId: "robinhood", dexId: "uniswap", baseToken: { address: base }, quoteToken: { address: OTHER },
  liquidity: liq === undefined ? undefined : { usd: liq }, marketCap: mc, fdv,
});

describe("parseDexScreenerPairs", () => {
  it("picks the deepest pair where our token is the base; mc = marketCap", () => {
    const m = parseDexScreenerPairs([pair(TOKEN.toUpperCase().replace("0X", "0x"), 12_000, 1_200_000), pair(TOKEN, 80_000, 1_100_000), pair(OTHER, 999_999, 5)], TOKEN);
    expect(m).toEqual({ mc: 1_100_000, liq: 80_000, lastKnownMc: 1_100_000, source: "dexscreener" });
  });
  it("falls back to fdv when marketCap is missing; missing liquidity counts as 0", () => {
    expect(parseDexScreenerPairs([pair(TOKEN, undefined, undefined, 420_000)], TOKEN)).toEqual({ mc: 420_000, liq: 0, lastKnownMc: 420_000, source: "dexscreener" });
  });
  it("carries the base token symbol when DexScreener reports one (imported callouts)", () => {
    const withSymbol = { ...pair(TOKEN, 50_000, 900_000), baseToken: { address: TOKEN, symbol: " INTERNET " } };
    expect(parseDexScreenerPairs([withSymbol], TOKEN).symbol).toBe("INTERNET");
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
  it("calls /token-pairs/v1/robinhood/<lowercase> without an API key", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`${DEXSCREENER_BASE}/token-pairs/v1/robinhood/${TOKEN}`);
      return new Response(JSON.stringify([pair(TOKEN, 50_000, 900_000)]), { status: 200, headers: { "content-type": "application/json" } });
    });
    const a = createDexScreenerAdapter(4663, fetchImpl as unknown as typeof fetch);
    expect(a.name).toBe("dexscreener");
    expect((await a.getMarket(TOKEN.toUpperCase().replace("0X", "0x"))).mc).toBe(900_000);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.stringify(init.headers)).not.toMatch(/api-key/i);
  });
  it("404 → dead market, 500 → throws, testnet id → no slug", async () => {
    const r404 = createDexScreenerAdapter(4663, (async () => new Response("", { status: 404 })) as unknown as typeof fetch);
    expect((await r404.getMarket(TOKEN)).mc).toBeNull();
    const r500 = createDexScreenerAdapter(4663, (async () => new Response("", { status: 500 })) as unknown as typeof fetch);
    await expect(r500.getMarket(TOKEN)).rejects.toThrow(/HTTP 500/);
    expect(() => createDexScreenerAdapter(46630)).toThrow(/no chain slug/);
  });
});

describe("getMarketCached", () => {
  afterEach(() => setPriceAdapterForTest(null));
  it("caches per lowercase token so case variants hit the adapter once", async () => {
    const getMarket = vi.fn(async () => ({ mc: 1, liq: 1, lastKnownMc: 1, source: "test" }));
    setPriceAdapterForTest({ name: "test", getMarket });
    await getMarketCached(TOKEN, 1000);
    await getMarketCached(TOKEN.toUpperCase().replace("0X", "0x"), 1001);
    expect(getMarket).toHaveBeenCalledTimes(1);
    expect(getMarket).toHaveBeenCalledWith(TOKEN);
  });
});
