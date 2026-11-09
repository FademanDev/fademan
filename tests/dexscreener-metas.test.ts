import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DEXSCREENER_BASE } from "@/lib/price/dexscreener";
import { fetchTrendingPumpfunCandidates, isPumpfunOrigin, parseMetaPairs, parseTrendingMetas } from "@/lib/tokens/dexscreener-metas";
import { addr } from "./helpers/solana";

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/dexscreener/${name}`, import.meta.url), "utf8"));

describe("isPumpfunOrigin", () => {
  it("mint suffix `pump` (exact case) or pump.fun / PumpSwap dexId", () => {
    expect(isPumpfunOrigin("GMzuntWYJLpNuCizrSR7ZXggiMdDzTNiEmSNHHunpump", "raydium")).toBe(true);
    expect(isPumpfunOrigin(addr(1), "pumpswap")).toBe(true);
    expect(isPumpfunOrigin(addr(1), "pumpfun")).toBe(true);
    expect(isPumpfunOrigin(addr(1), "raydium")).toBe(false);
    expect(isPumpfunOrigin("GMzuntWYJLpNuCizrSR7ZXggiMdDzTNiEmSNHHunPUMP", "raydium")).toBe(false);
    expect(isPumpfunOrigin(addr(1), undefined)).toBe(false);
  });
});

describe("parseTrendingMetas", () => {
  it("reads the saved public response: unique slugs in order, capped", () => {
    const slugs = parseTrendingMetas(fixture("metas-trending.json"), 10);
    expect(slugs).toHaveLength(10);
    expect(new Set(slugs).size).toBe(10);
    expect(parseTrendingMetas(fixture("metas-trending.json"), 3)).toEqual(slugs.slice(0, 3));
  });
  it("unknown shape or no usable slug → throws (never a silently empty list)", () => {
    expect(() => parseTrendingMetas({ metas: [] }, 10)).toThrow(/array expected/);
    expect(() => parseTrendingMetas([], 10)).toThrow(/no trending meta slug/);
    expect(() => parseTrendingMetas([{ slug: "../etc" }, { name: "x" }], 10)).toThrow(/no trending meta slug/);
    expect(parseTrendingMetas([{ slug: "cat" }, { slug: "cat" }, { slug: "Bad Slug" }, { slug: "dog" }], 10)).toEqual(["cat", "dog"]);
  });
});

describe("parseMetaPairs", () => {
  it("keeps Solana pump.fun-origin base tokens only (saved public response)", () => {
    const body = fixture("meta-x402.json") as { pairs: { chainId: string; dexId: string; baseToken: { address: string } }[] };
    const out = parseMetaPairs(body);
    expect(out.length).toBeGreaterThan(0);
    for (const c of out) {
      const pair = body.pairs.find((p) => p.baseToken.address === c.mint);
      expect(pair?.chainId).toBe("solana");
      expect(isPumpfunOrigin(c.mint, pair?.dexId)).toBe(true);
    }
    const nonPump = body.pairs.filter((p) => p.chainId === "solana" && !isPumpfunOrigin(p.baseToken.address, p.dexId));
    expect(nonPump.length).toBeGreaterThan(0); // the fixture really has raydium non-pump tokens that are dropped
    for (const p of nonPump) expect(out.map((c) => c.mint)).not.toContain(p.baseToken.address);
    expect(new Set(out.map((c) => c.mint)).size).toBe(out.length);
  });
  it("other chains are ignored; no pairs array → throws", () => {
    const evm = { pairs: [{ chainId: "robinhood", dexId: "pumpswap", baseToken: { address: "0xabcpump", symbol: "E" } }] };
    expect(parseMetaPairs(evm)).toEqual([]);
    expect(() => parseMetaPairs({})).toThrow(/pairs array expected/);
    expect(() => parseMetaPairs(null)).toThrow(/pairs array expected/);
  });
});

describe("fetchTrendingPumpfunCandidates", () => {
  it("trending → each meta (no API key), merged and unique", async () => {
    const MINT = addr(5);
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u === `${DEXSCREENER_BASE}/metas/trending/v1`) return new Response(JSON.stringify([{ slug: "cat" }, { slug: "dog" }]), { status: 200 });
      return new Response(JSON.stringify({ pairs: [{ chainId: "solana", dexId: "pumpswap", baseToken: { address: MINT, symbol: "M" } }] }), { status: 200 });
    });
    const r = await fetchTrendingPumpfunCandidates(10, fetchImpl as unknown as typeof fetch);
    expect(r.metas).toEqual(["cat", "dog"]);
    expect(r.candidates).toEqual([{ mint: MINT, symbol: "M" }]);
    expect(fetchImpl.mock.calls.map((c) => String(c[0]))).toContain(`${DEXSCREENER_BASE}/metas/meta/v1/dog`);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.stringify(init.headers)).not.toMatch(/api-key|user-agent|origin|referer/i);
  });
  it("one failing meta fails the whole source", async () => {
    const fetchImpl = (async (url: string | URL | Request) =>
      String(url).endsWith("/trending/v1") ? new Response(JSON.stringify([{ slug: "cat" }]), { status: 200 }) : new Response("", { status: 503 })) as unknown as typeof fetch;
    await expect(fetchTrendingPumpfunCandidates(10, fetchImpl)).rejects.toThrow(/HTTP 503/);
  });
});
