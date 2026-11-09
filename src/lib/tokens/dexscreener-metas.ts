/**
 * Candidate source `dexscreener` for the automatic Call Desk token list (docs/PLAN-AUTO-TOKEN-LIST.md v0.4, owner
 * decision 2026-11-10): DexScreener trending metas → pairs of each meta → Solana pairs of pump.fun origin.
 * Free, no API key, plain `fetch` with standard headers (no impersonation). The endpoints are not documented in detail,
 * so parsing is defensive: an unknown shape throws and the run fails instead of producing a silently empty list.
 * Parsers are pure and unit-tested against saved public responses (tests/fixtures/dexscreener/).
 */
import "server-only";
import { DEXSCREENER_BASE } from "@/lib/price/dexscreener";

export interface TokenCandidate {
  mint: string;
  /** Symbol as the source reports it (trimmed); market data may override it. */
  symbol: string | null;
}

const PUMPFUN_DEX_IDS: ReadonlySet<string> = new Set(["pumpfun", "pumpswap"]);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** pump.fun origin: vanity mint suffix `pump`, or traded on the pump.fun curve / PumpSwap. Exact case. Pure. */
export function isPumpfunOrigin(mint: string, dexId: unknown): boolean {
  return mint.endsWith("pump") || (typeof dexId === "string" && PUMPFUN_DEX_IDS.has(dexId));
}

/** Pure. Body of /metas/trending/v1 → first `limit` unique slugs, in DexScreener order. Not an array or no slug → throws. */
export function parseTrendingMetas(body: unknown, limit: number): string[] {
  if (!Array.isArray(body)) throw new Error("dexscreener metas: unexpected trending body (array expected)");
  const slugs: string[] = [];
  for (const m of body as { slug?: unknown }[]) {
    if (slugs.length >= limit) break;
    const slug = m && typeof m === "object" && typeof m.slug === "string" ? m.slug.trim() : "";
    if (SLUG_RE.test(slug) && !slugs.includes(slug)) slugs.push(slug);
  }
  if (slugs.length === 0) throw new Error("dexscreener metas: no trending meta slug");
  return slugs;
}

interface MetaPairLike {
  chainId?: unknown;
  dexId?: unknown;
  baseToken?: { address?: unknown; symbol?: unknown };
}

/** Pure. Body of /metas/meta/v1/{slug} → Solana base tokens of pump.fun origin (unique). No `pairs` array → throws. */
export function parseMetaPairs(body: unknown): TokenCandidate[] {
  const pairs = body && typeof body === "object" ? (body as { pairs?: unknown }).pairs : undefined;
  if (!Array.isArray(pairs)) throw new Error("dexscreener metas: unexpected meta body (pairs array expected)");
  const out = new Map<string, TokenCandidate>();
  for (const p of pairs as MetaPairLike[]) {
    if (!p || typeof p !== "object" || p.chainId !== "solana") continue;
    const mint = typeof p.baseToken?.address === "string" ? p.baseToken.address.trim() : "";
    if (!mint || out.has(mint) || !isPumpfunOrigin(mint, p.dexId)) continue;
    const symbol = typeof p.baseToken?.symbol === "string" && p.baseToken.symbol.trim() ? p.baseToken.symbol.trim() : null;
    out.set(mint, { mint, symbol });
  }
  return [...out.values()];
}

async function getJson(path: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(`${DEXSCREENER_BASE}${path}`, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`dexscreener metas: HTTP ${res.status} on ${path.split("/").slice(0, 4).join("/")}`);
  return res.json();
}

/** Trending metas → pump.fun-origin Solana tokens, unique by mint. One failed request fails the whole source. */
export async function fetchTrendingPumpfunCandidates(metaLimit: number, fetchImpl: typeof fetch = fetch): Promise<{ metas: string[]; candidates: TokenCandidate[] }> {
  const metas = parseTrendingMetas(await getJson("/metas/trending/v1", fetchImpl), metaLimit);
  const bodies = await Promise.all(metas.map((slug) => getJson(`/metas/meta/v1/${encodeURIComponent(slug)}`, fetchImpl)));
  const out = new Map<string, TokenCandidate>();
  for (const body of bodies) for (const c of parseMetaPairs(body)) if (!out.has(c.mint)) out.set(c.mint, c);
  return { metas, candidates: [...out.values()] };
}
