import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEXSCREENER_BASE,
  DEXSCREENER_TOKENS_BATCH,
  createDexScreenerAdapter,
  dexScreenerSlug,
  fetchDexScreenerMarkets,
  fetchDexScreenerTokenPairs,
  parseDexScreenerPairs,
  summarizeDexScreenerPairs,
} from "@/lib/price/dexscreener";
import { getMarketCached, setPriceAdapterForTest } from "@/lib/price";
import { addr } from "./helpers/evm";
import { toChecksum } from "@/lib/auth/address";

const TOKEN = addr(0xab);
const OTHER = addr(0xcd);
/** DexScreener answers with EIP-55 (mixed-case) addresses; our storage form is lowercase. */
const TOKEN_55 = toChecksum(TOKEN);
const MAINNET = 4663;
const pair = (base: string, liq: number | undefined, mc: number | undefined, fdv?: number, priceUsd?: string) => ({
  chainId: "robinhood", dexId: "uniswap", baseToken: { address: base }, quoteToken: { address: OTHER },
  liquidity: liq === undefined ? undefined : { usd: liq }, marketCap: mc, fdv, priceUsd,
});

describe("parseDexScreenerPairs", () => {
  it("picks the deepest pair where our token is the base (any address case); mc = marketCap", () => {
    const m = parseDexScreenerPairs([pair(TOKEN, 12_000, 1_200_000), pair(TOKEN_55, 80_000, 1_100_000), pair(OTHER, 999_999, 5)], TOKEN);
    expect(m).toEqual({ mc: 1_100_000, liq: 80_000, lastKnownMc: 1_100_000, source: "dexscreener" });
    expect(TOKEN_55).not.toBe(TOKEN); // the checksum form really differs, or this test proves nothing
    expect(parseDexScreenerPairs([pair(TOKEN_55, 80_000, 1_100_000)], TOKEN).mc).toBe(1_100_000);
    expect(parseDexScreenerPairs([pair(TOKEN, 80_000, 1_100_000)], TOKEN_55).mc).toBe(1_100_000);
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
  it("calls /token-pairs/v1/robinhood/<lowercase token> without an API key", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`${DEXSCREENER_BASE}/token-pairs/v1/robinhood/${TOKEN}`);
      return new Response(JSON.stringify([pair(TOKEN_55, 50_000, 900_000)]), { status: 200, headers: { "content-type": "application/json" } });
    });
    const a = createDexScreenerAdapter(MAINNET, fetchImpl as unknown as typeof fetch);
    expect(a.name).toBe("dexscreener");
    expect((await a.getMarket(TOKEN_55)).mc).toBe(900_000);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.stringify(init.headers)).not.toMatch(/api-key/i);
  });
  it("404 → dead market, 500 → throws, testnet → no chain slug", async () => {
    const r404 = createDexScreenerAdapter(MAINNET, (async () => new Response("", { status: 404 })) as unknown as typeof fetch);
    expect((await r404.getMarket(TOKEN)).mc).toBeNull();
    const r500 = createDexScreenerAdapter(MAINNET, (async () => new Response("", { status: 500 })) as unknown as typeof fetch);
    await expect(r500.getMarket(TOKEN)).rejects.toThrow(/HTTP 500/);
    expect(() => createDexScreenerAdapter(46630)).toThrow(/no chain slug/);
    expect(dexScreenerSlug(MAINNET)).toBe("robinhood");
  });
});

describe("getMarketCached", () => {
  afterEach(() => setPriceAdapterForTest(null));
  it("caches per token whatever the address case; the adapter always gets the lowercase form", async () => {
    const getMarket = vi.fn(async () => ({ mc: 1, liq: 1, lastKnownMc: 1, source: "test" }));
    setPriceAdapterForTest({ name: "test", getMarket });
    await getMarketCached(TOKEN_55, 1000);
    await getMarketCached(TOKEN, 1001);
    expect(getMarket).toHaveBeenCalledTimes(1);
    expect(getMarket).toHaveBeenCalledWith(TOKEN);
  });
});

describe("summarizeDexScreenerPairs (automatic token list)", () => {
  const p = (base: string, liq: number | undefined, created: unknown, symbol?: string) => ({ chainId: "robinhood", baseToken: { address: base, symbol }, liquidity: liq === undefined ? undefined : { usd: liq }, pairCreatedAt: created });
  it("deepest liquidity + its symbol, oldest valid pairCreatedAt, only requested base tokens; keys are lowercase", () => {
    const out = summarizeDexScreenerPairs([p(TOKEN_55, 20_000, 2_000, "A"), p(TOKEN, 90_000, 5_000, "B"), p(TOKEN_55, 1, "x"), p(OTHER, 1, 1, "O")], [TOKEN_55]);
    expect([...out.keys()]).toEqual([TOKEN]);
    expect(out.get(TOKEN)).toEqual({ liqUsd: 90_000, symbol: "B", pairCreatedAt: 2_000 });
  });
  it("missing pairCreatedAt → null; non-array → throws", () => {
    expect(summarizeDexScreenerPairs([p(TOKEN, 5, undefined, " S ")], [TOKEN]).get(TOKEN)).toEqual({ liqUsd: 5, symbol: "S", pairCreatedAt: null });
    expect(() => summarizeDexScreenerPairs({ pairs: [] }, [TOKEN])).toThrow(/array expected/);
  });
  it("reads the saved public /tokens/v1/robinhood response (mixed-case addresses) for lowercase database tokens", () => {
    const body = JSON.parse(readFileSync(new URL("./fixtures/dexscreener/tokens-batch.json", import.meta.url), "utf8")) as { chainId: string; baseToken: { address: string } }[];
    expect(body.every((x) => x.chainId === "robinhood")).toBe(true);
    expect(body.some((x) => x.baseToken.address !== x.baseToken.address.toLowerCase())).toBe(true); // DexScreener really sends EIP-55
    const mints = body.map((x) => x.baseToken.address.toLowerCase());
    const out = summarizeDexScreenerPairs(body, mints);
    expect(out.size).toBe(new Set(mints).size);
    expect([...out.keys()].sort()).toEqual([...new Set(mints)].sort());
    for (const m of out.values()) {
      expect(m.liqUsd).toBeGreaterThan(0);
      expect(m.pairCreatedAt).toBeGreaterThan(1_600_000_000_000);
    }
  });
});

describe("fetchDexScreenerMarkets", () => {
  it("batches 30 unique tokens per /tokens/v1/robinhood request", async () => {
    const mints = Array.from({ length: 65 }, (_, i) => addr(100 + i));
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      urls.push(String(url));
      const asked = String(url).split("/tokens/v1/robinhood/")[1].split(",");
      return new Response(JSON.stringify(asked.map((m) => ({ baseToken: { address: toChecksum(m), symbol: "X" }, liquidity: { usd: 1 }, pairCreatedAt: 1 }))), { status: 200 });
    });
    const out = await fetchDexScreenerMarkets(MAINNET, [...mints, toChecksum(mints[0])], fetchImpl as unknown as typeof fetch);
    expect(DEXSCREENER_TOKENS_BATCH).toBe(30);
    expect(urls).toHaveLength(3);
    expect(urls[0].startsWith(`${DEXSCREENER_BASE}/tokens/v1/robinhood/`)).toBe(true);
    expect(out.size).toBe(65);
    expect(out.has(mints[0])).toBe(true);
    await expect(fetchDexScreenerMarkets(46630, mints)).rejects.toThrow(/no chain slug/);
    expect(await fetchDexScreenerMarkets(MAINNET, [], fetchImpl as unknown as typeof fetch)).toEqual(new Map());
  });
  it("HTTP error throws; token-pairs re-check 404 → null", async () => {
    await expect(fetchDexScreenerMarkets(MAINNET, [TOKEN], (async () => new Response("", { status: 429 })) as unknown as typeof fetch)).rejects.toThrow(/HTTP 429/);
    expect(await fetchDexScreenerTokenPairs(MAINNET, TOKEN, (async () => new Response("", { status: 404 })) as unknown as typeof fetch)).toBeNull();
    const ok = (async () => new Response(JSON.stringify([{ baseToken: { address: TOKEN_55 }, liquidity: { usd: 7 }, pairCreatedAt: 9 }]), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchDexScreenerTokenPairs(MAINNET, TOKEN, ok)).toEqual({ liqUsd: 7, symbol: null, pairCreatedAt: 9 });
  });
});
