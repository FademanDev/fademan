import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DEXSCREENER_BASE } from "@/lib/price/dexscreener";
import { fetchTrendingCandidates, parseMetaPairs, parseTrendingMetas } from "@/lib/tokens/dexscreener-metas";
import { toChecksum } from "@/lib/auth/address";
import { addr } from "./helpers/evm";

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/dexscreener/${name}`, import.meta.url), "utf8"));
// The saved /metas/meta/v1 responses were captured in the Robinhood edition (2026-11-14). The parser is chain-agnostic
// (the slug is a parameter), so they stay valid; on 2026-12-03 none of the 18 trending metas held an `elysium` pair.
const SLUG = "robinhood";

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
  it("keeps the base tokens of pairs on our chain only, lowercased (saved public response)", () => {
    const body = fixture("meta-cat.json") as { pairs: { chainId: string; baseToken: { address: string } }[] };
    const ours = body.pairs.filter((p) => p.chainId === SLUG);
    expect(ours.length).toBeGreaterThan(0);
    expect(body.pairs.some((p) => p.chainId === "solana")).toBe(true); // the fixture really has other chains that are dropped
    const out = parseMetaPairs(body, SLUG);
    expect(out.map((c) => c.mint).sort()).toEqual([...new Set(ours.map((p) => p.baseToken.address.toLowerCase()))].sort());
    for (const c of out) expect(c.mint).toMatch(/^0x[0-9a-f]{40}$/);
    // DexScreener sends EIP-55; the database CHECK only takes lowercase
    expect(ours.some((p) => p.baseToken.address !== p.baseToken.address.toLowerCase())).toBe(true);
  });
  it("no pump.fun-origin rule on this chain: any dex counts", () => {
    const A = addr(0xa1);
    const body = { pairs: [{ chainId: SLUG, dexId: "uniswap", baseToken: { address: toChecksum(A), symbol: " AAA " } }, { chainId: SLUG, dexId: "aero", baseToken: { address: A, symbol: "dup" } }] };
    expect(parseMetaPairs(body, SLUG)).toEqual([{ mint: A, symbol: "AAA" }]);
  });
  it("other chains and malformed addresses are ignored; no pairs array → throws", () => {
    const body = { pairs: [{ chainId: "solana", baseToken: { address: "GMzuntWYJLpNuCizrSR7ZXggiMdDzTNiEmSNHHunpump", symbol: "S" } }, { chainId: SLUG, baseToken: { address: "0xabc", symbol: "E" } }, { chainId: SLUG, baseToken: {} }] };
    expect(parseMetaPairs(body, SLUG)).toEqual([]);
    expect(() => parseMetaPairs({}, SLUG)).toThrow(/pairs array expected/);
    expect(() => parseMetaPairs(null, SLUG)).toThrow(/pairs array expected/);
  });
});

describe("fetchTrendingCandidates", () => {
  it("trending → each meta (no API key), merged and unique", async () => {
    const MINT = addr(5);
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u === `${DEXSCREENER_BASE}/metas/trending/v1`) return new Response(JSON.stringify([{ slug: "cat" }, { slug: "dog" }]), { status: 200 });
      return new Response(JSON.stringify({ pairs: [{ chainId: SLUG, dexId: "uniswap", baseToken: { address: toChecksum(MINT), symbol: "M" } }] }), { status: 200 });
    });
    const r = await fetchTrendingCandidates(SLUG, 10, fetchImpl as unknown as typeof fetch);
    expect(r.metas).toEqual(["cat", "dog"]);
    expect(r.candidates).toEqual([{ mint: MINT, symbol: "M" }]);
    expect(fetchImpl.mock.calls.map((c) => String(c[0]))).toContain(`${DEXSCREENER_BASE}/metas/meta/v1/dog`);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.stringify(init.headers)).not.toMatch(/api-key|user-agent|origin|referer/i);
  });
  it("one failing meta fails the whole source", async () => {
    const fetchImpl = (async (url: string | URL | Request) =>
      String(url).endsWith("/trending/v1") ? new Response(JSON.stringify([{ slug: "cat" }]), { status: 200 }) : new Response("", { status: 503 })) as unknown as typeof fetch;
    await expect(fetchTrendingCandidates(SLUG, 10, fetchImpl)).rejects.toThrow(/HTTP 503/);
  });
});
