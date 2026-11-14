/**
 * Automatic Call Desk token list: pure selection and write plan (docs/PLAN-AUTO-TOKEN-LIST.md v0.4 §2 steps 3-4).
 * No I/O. Invariants (unit-tested):
 * - a blocked mint is never selected and never set `allowed` (the manual blocklist always wins);
 * - a `managed = 'manual'` row is never inserted, updated, or deactivated;
 * - only `managed = 'auto'` rows are deactivated when they no longer qualify.
 */
import type { TokenMarketSummary } from "@/lib/price/dexscreener";

export type TokenListOrigin = "dexscreener" | "activity";

export interface AutoCandidate {
  mint: string;
  origin: TokenListOrigin;
  symbol: string | null;
}

export interface TokenRuleState {
  mint: string;
  managed: "manual" | "auto";
  allowed: boolean;
  blocked: boolean;
}

export interface AutoTokenRules {
  minLiquidityUsd: number;
  minAgeHours: number;
  max: number;
}

export type AutoSkipReason =
  | "excluded_mint"
  | "blocked"
  | "kept_manual"
  | "no_market"
  | "no_symbol"
  | "low_liquidity"
  | "unknown_age"
  | "too_new"
  | "over_limit";

export interface SelectedToken {
  mint: string;
  symbol: string;
  liqUsd: number;
  pairCreatedAt: number;
}

export interface AutoSelection {
  selected: SelectedToken[];
  skipped: Partial<Record<AutoSkipReason, number>>;
}

/** token_rules.symbol CHECK: 1..16 characters. */
export const TOKEN_SYMBOL_MAX = 16;

export function cleanSymbol(s: string | null | undefined): string | null {
  if (typeof s !== "string") return null;
  const t = [...s.trim()].slice(0, TOKEN_SYMBOL_MAX).join("").trim();
  return t.length > 0 ? t : null;
}

/**
 * Filters candidates (deduplicated by LOWERCASE address: the same token in EIP-55 and lowercase form is one token) and
 * keeps the top `rules.max` by liquidity (ties: address ascending). `markets`, `existing` and `excludedMints` are
 * expected with lowercase keys (the database and the DexScreener adapter both give that).
 * Order of checks: excluded ($FADE, quote mints) → blocked → manual row → market → symbol → liquidity → age.
 */
export function selectAutoTokens(input: {
  candidates: readonly AutoCandidate[];
  markets: ReadonlyMap<string, TokenMarketSummary>;
  existing: readonly TokenRuleState[];
  excludedMints: ReadonlySet<string>;
  now: Date;
  rules: AutoTokenRules;
}): AutoSelection {
  const { candidates, markets, existing, excludedMints, now, rules } = input;
  const rows = new Map(existing.map((r) => [r.mint, r]));
  const skipped: AutoSelection["skipped"] = {};
  const bump = (r: AutoSkipReason) => {
    skipped[r] = (skipped[r] ?? 0) + 1;
  };
  const minCreatedAt = now.getTime() - rules.minAgeHours * 3_600_000;
  const seen = new Set<string>();
  const passing: SelectedToken[] = [];

  for (const c of candidates) {
    const mint = c.mint.trim().toLowerCase();
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);
    if (excludedMints.has(mint)) { bump("excluded_mint"); continue; }
    const row = rows.get(mint);
    if (row?.blocked) { bump("blocked"); continue; }
    if (row?.managed === "manual") { bump("kept_manual"); continue; }
    const market = markets.get(mint);
    if (!market) { bump("no_market"); continue; }
    const symbol = cleanSymbol(market.symbol) ?? cleanSymbol(c.symbol);
    if (symbol === null) { bump("no_symbol"); continue; }
    if (!(market.liqUsd >= rules.minLiquidityUsd)) { bump("low_liquidity"); continue; }
    if (market.pairCreatedAt === null) { bump("unknown_age"); continue; }
    if (market.pairCreatedAt > minCreatedAt) { bump("too_new"); continue; }
    passing.push({ mint, symbol, liqUsd: market.liqUsd, pairCreatedAt: market.pairCreatedAt });
  }

  passing.sort((a, b) => b.liqUsd - a.liqUsd || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));
  const selected = passing.slice(0, Math.max(0, rules.max));
  const over = passing.length - selected.length;
  if (over > 0) skipped.over_limit = over;
  return { selected, skipped };
}

export interface TokenWritePlan {
  /** New mints: insert as `managed = 'auto'`, allowed. */
  insert: SelectedToken[];
  /** Existing `auto`, unblocked rows that qualify again: refresh symbol/liquidity, allowed. */
  update: SelectedToken[];
  /** Existing `auto` rows still allowed that no longer qualify: set allowed = false (open calls still settle). */
  deactivate: string[];
}

/** Pure. Turns a selection into writes; manual and blocked rows never appear in insert/update. */
export function planTokenWrites(selected: readonly SelectedToken[], existing: readonly TokenRuleState[]): TokenWritePlan {
  const rows = new Map(existing.map((r) => [r.mint, r]));
  const chosen = new Set<string>();
  const insert: SelectedToken[] = [];
  const update: SelectedToken[] = [];
  for (const t of selected) {
    const row = rows.get(t.mint);
    if (!row) insert.push(t);
    else if (row.managed === "auto" && !row.blocked) update.push(t);
    else continue;
    chosen.add(t.mint);
  }
  const deactivate = existing.filter((r) => r.managed === "auto" && r.allowed && !chosen.has(r.mint)).map((r) => r.mint);
  return { insert, update, deactivate };
}
