/**
 * Candidate source `dexscreener` for the automatic Call Desk token list (docs/PLAN-AUTO-TOKEN-LIST.md, owner decisions
 * 2026-11-10, 2026-11-14 and 2026-12-03): DexScreener trending metas → pairs of each meta → pairs on OUR chain (slug
 * `elysium`). The Solana edition also required a pump.fun origin; that filter has no equivalent here and is gone.
 * Since 2026-12-18 (owner: "make the desk usable") the source ALSO reads the pairs of each quote asset on our chain
 * (/token-pairs/v1/{slug}/{quote} for WHYPE, USDC, KNTQ and native HYPE): the global trending metas never held an
 * Elysium pair, so the list stayed empty on mainnet (refresh-tokens logged 0 candidates every day).
 * Look-alike quote tokens are kept out by the manual blocklist (token_rules.blocked), not by this module.
 * Free, no API key, plain `fetch` with standard headers (no impersonation). The endpoints are not documented in detail,
 * so parsing is defensive: an unknown shape throws and the run fails instead of producing a silently empty list.
 * Parsers are pure and unit-tested against saved public responses (tests/fixtures/dexscreener/).
 */
import "server-only";
import { DEXSCREENER_BASE } from "@/lib/price/dexscreener";

export interface TokenCandidate {
  /** Token contract, lowercase. */
  mint: string;
  /** Symbol as the source reports it (trimmed); market data may override it. */
  symbol: string | null;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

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
  baseToken?: { address?: unknown; symbol?: unknown };
}

/**
 * Pure. Body of /metas/meta/v1/{slug} → base tokens of the pairs on chain `chainSlug` (unique, lowercase; DexScreener
 * returns EIP-55 addresses). No `pairs` array → throws.
 */
export function parseMetaPairs(body: unknown, chainSlug: string): TokenCandidate[] {
  const pairs = body && typeof body === "object" ? (body as { pairs?: unknown }).pairs : undefined;
  if (!Array.isArray(pairs)) throw new Error("dexscreener metas: unexpected meta body (pairs array expected)");
  const out = new Map<string, TokenCandidate>();
  for (const p of pairs as MetaPairLike[]) {
    if (!p || typeof p !== "object" || p.chainId !== chainSlug) continue;
    const raw = typeof p.baseToken?.address === "string" ? p.baseToken.address.trim() : "";
    if (!EVM_ADDRESS_RE.test(raw)) continue;
    const mint = raw.toLowerCase();
    if (out.has(mint)) continue;
    const symbol = typeof p.baseToken?.symbol === "string" && p.baseToken.symbol.trim() ? p.baseToken.symbol.trim() : null;
    out.set(mint, { mint, symbol });
  }
  return [...out.values()];
}

interface QuotePairLike extends MetaPairLike {
  quoteToken?: MetaPairLike["baseToken"];
}

/**
 * DexScreener's address for a chain's NATIVE coin in v4 pools (native HYPE pairs on Elysium report quoteToken
 * 0x000…000, symbol HYPE; seen 2026-12-18 on the live FADE/HYPE pair). Not a token: queried as a quote, never a candidate.
 */
export const DEXSCREENER_NATIVE_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * Pure. Body of /token-pairs/v1/{chain}/{quote}: an array of pairs that contain `quote` on either side. Returns the
 * OTHER side of each pair on chain `chainSlug` (unique, lowercase), skipping every address in `quotes` and the native
 * placeholder, so a USDC/WHYPE pair yields nothing. Not an array → throws.
 */
export function parseQuotePairs(body: unknown, chainSlug: string, quotes: ReadonlySet<string>): TokenCandidate[] {
  if (!Array.isArray(body)) throw new Error("dexscreener pairs: unexpected token-pairs body (array expected)");
  const out = new Map<string, TokenCandidate>();
  for (const p of body as QuotePairLike[]) {
    if (!p || typeof p !== "object" || p.chainId !== chainSlug) continue;
    for (const side of [p.baseToken, p.quoteToken]) {
      const raw = typeof side?.address === "string" ? side.address.trim() : "";
      if (!EVM_ADDRESS_RE.test(raw)) continue;
      const mint = raw.toLowerCase();
      if (mint === DEXSCREENER_NATIVE_ADDRESS || quotes.has(mint) || out.has(mint)) continue;
      const symbol = typeof side?.symbol === "string" && side.symbol.trim() ? side.symbol.trim() : null;
      out.set(mint, { mint, symbol });
    }
  }
  return [...out.values()];
}

async function getJson(path: string, fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(`${DEXSCREENER_BASE}${path}`, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`dexscreener metas: HTTP ${res.status} on ${path.split("/").slice(0, 4).join("/")}`);
  return res.json();
}

/** Trending metas → tokens traded on `chainSlug`, unique by address. One failed request fails the whole source. */
export async function fetchTrendingCandidates(chainSlug: string, metaLimit: number, fetchImpl: typeof fetch = fetch): Promise<{ metas: string[]; candidates: TokenCandidate[] }> {
  const metas = parseTrendingMetas(await getJson("/metas/trending/v1", fetchImpl), metaLimit);
  const bodies = await Promise.all(metas.map((slug) => getJson(`/metas/meta/v1/${encodeURIComponent(slug)}`, fetchImpl)));
  const out = new Map<string, TokenCandidate>();
  for (const body of bodies) for (const c of parseMetaPairs(body, chainSlug)) if (!out.has(c.mint)) out.set(c.mint, c);
  return { metas, candidates: [...out.values()] };
}

/**
 * Pairs of each quote asset (plus native HYPE) on `chainSlug` → the tokens traded against them, unique by address.
 * DexScreener returns at most ~30 pairs per query, deepest first in practice. One failed request fails the whole source.
 */
export async function fetchQuotePairCandidates(chainSlug: string, quotes: ReadonlySet<string>, fetchImpl: typeof fetch = fetch): Promise<TokenCandidate[]> {
  if (quotes.size === 0) return []; // no quote table (testnet/mock ids): nothing to anchor the query on
  const queried = [...quotes, DEXSCREENER_NATIVE_ADDRESS];
  const bodies = await Promise.all(queried.map((q) => getJson(`/token-pairs/v1/${encodeURIComponent(chainSlug)}/${q}`, fetchImpl)));
  const out = new Map<string, TokenCandidate>();
  for (const body of bodies) for (const c of parseQuotePairs(body, chainSlug, quotes)) if (!out.has(c.mint)) out.set(c.mint, c);
  return [...out.values()];
}
