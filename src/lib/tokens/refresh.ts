/**
 * Automatic Call Desk token list job (cron /api/cron/refresh-tokens, daily 00:10 UTC; docs/PLAN-AUTO-TOKEN-LIST.md).
 * Flow: candidates per enabled source → DexScreener market data → selectAutoTokens (pure) → planTokenWrites (pure)
 * → guarded writes to token_rules. Any source or market failure throws BEFORE the first write, so yesterday's list
 * stays in force (no token is removed because a source broke). Manual rows and blocked rows are never touched.
 */
import "server-only";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { logger } from "@/lib/log";
import { dexScreenerSlug, fetchDexScreenerMarkets, fetchDexScreenerTokenPairs, type TokenMarketSummary } from "@/lib/price/dexscreener";
import { quoteTokensFor } from "@/lib/chain/quote-tokens";
import {
  AUTO_TOKEN_ACTIVITY_DAYS,
  AUTO_TOKEN_AGE_RECHECK_MAX,
  AUTO_TOKEN_MAX,
  AUTO_TOKEN_META_LIMIT,
  AUTO_TOKEN_MIN_AGE_HOURS,
  AUTO_TOKEN_MIN_LIQUIDITY_USD,
} from "@/lib/rules";
import { fetchQuotePairCandidates, fetchTrendingCandidates, type TokenCandidate } from "@/lib/tokens/dexscreener-metas";
import { fetchActivityCandidates } from "@/lib/tokens/activity";
import { planTokenWrites, selectAutoTokens, type AutoCandidate, type AutoSelection, type TokenRuleState } from "@/lib/tokens/select";
import type { TokenListSourceName } from "@/lib/env-types";

export interface TokenRefreshSummary {
  ran: boolean;
  idle?: "no_source";
  /** Trending meta slugs read (dexscreener source). */
  metas?: string[];
  candidates: Partial<Record<TokenListSourceName, number>>;
  /** Auto tokens allowed after this run. */
  allowed: number;
  inserted: number;
  updated: number;
  removed: number;
  ageRechecks: number;
  skipped: AutoSelection["skipped"];
}

async function readTokenRules(): Promise<TokenRuleState[]> {
  const { data, error } = await getServiceClient().from("token_rules").select("mint, managed, allowed, blocked");
  if (error) throw new Error(`token_rules select: ${error.message}`);
  return (data ?? []) as TokenRuleState[];
}

export async function runTokenRefresh(now: Date, fetchImpl: typeof fetch = fetch): Promise<TokenRefreshSummary> {
  const env = getEnv();
  const summary: TokenRefreshSummary = { ran: false, candidates: {}, allowed: 0, inserted: 0, updated: 0, removed: 0, ageRechecks: 0, skipped: {} };
  if (env.tokenListSources.length === 0) return { ...summary, idle: "no_source" };
  summary.ran = true;

  // 1. Candidates. A failing source throws: nothing has been written yet.
  const candidates: AutoCandidate[] = [];
  const add = (origin: TokenListSourceName, list: TokenCandidate[]) => {
    summary.candidates[origin] = list.length;
    for (const c of list) candidates.push({ mint: c.mint.toLowerCase(), symbol: c.symbol, origin });
  };
  if (env.tokenListSources.includes("dexscreener")) {
    const slug = dexScreenerSlug(env.chainId);
    const { metas, candidates: trending } = await fetchTrendingCandidates(slug, AUTO_TOKEN_META_LIMIT, fetchImpl);
    // Pairs against the chain's quote assets (2026-12-18): the only DexScreener view that lists Elysium tokens today.
    const paired = await fetchQuotePairCandidates(slug, quoteTokensFor(env.chainId), fetchImpl);
    summary.metas = metas;
    add("dexscreener", [...trending, ...paired]);
  }
  if (env.tokenListSources.includes("activity")) add("activity", await fetchActivityCandidates(now, AUTO_TOKEN_ACTIVITY_DAYS));

  // 2. Current rules + market data (skip tokens that can never qualify, to save requests). All addresses lowercase.
  const existing = await readTokenRules();
  const excludedMints = new Set<string>(quoteTokensFor(env.chainId));
  if (env.fadeToken) excludedMints.add(env.fadeToken.toLowerCase());
  const skipFetch = new Set(existing.filter((r) => r.blocked || r.managed === "manual").map((r) => r.mint));
  const toQuote = [...new Set(candidates.map((c) => c.mint))].filter((m) => !excludedMints.has(m) && !skipFetch.has(m));
  const markets = new Map<string, TokenMarketSummary>(await fetchDexScreenerMarkets(env.chainId, toQuote, fetchImpl));

  // pairCreatedAt missing but liquid enough → re-check every pair of the mint (bounded).
  const recheck = [...markets].filter(([, m]) => m.pairCreatedAt === null && m.liqUsd >= AUTO_TOKEN_MIN_LIQUIDITY_USD).slice(0, AUTO_TOKEN_AGE_RECHECK_MAX);
  for (const [mint, m] of recheck) {
    const full = await fetchDexScreenerTokenPairs(env.chainId, mint, fetchImpl);
    summary.ageRechecks += 1;
    if (full?.pairCreatedAt != null) markets.set(mint, { ...m, pairCreatedAt: full.pairCreatedAt });
  }

  // 3. Select (pure) and plan (pure).
  const selection = selectAutoTokens({
    candidates,
    markets,
    existing,
    excludedMints,
    now,
    rules: { minLiquidityUsd: AUTO_TOKEN_MIN_LIQUIDITY_USD, minAgeHours: AUTO_TOKEN_MIN_AGE_HOURS, max: AUTO_TOKEN_MAX },
  });
  summary.skipped = selection.skipped;
  const plan = planTokenWrites(selection.selected, existing);

  // 4. Writes, each guarded so a row changed by an admin in the meantime is left alone.
  const db = getServiceClient();
  const stamp = now.toISOString();
  const fields = (t: (typeof selection.selected)[number]) => ({
    symbol: t.symbol,
    allowed: true,
    liq_usd: Math.round(t.liqUsd * 100) / 100,
    pair_created_at: new Date(t.pairCreatedAt).toISOString(),
    checked_at: stamp,
    updated_at: stamp,
  });

  if (plan.insert.length > 0) {
    const { data, error } = await db
      .from("token_rules")
      .upsert(plan.insert.map((t) => ({ mint: t.mint, blocked: false, managed: "auto", ...fields(t) })), { onConflict: "mint", ignoreDuplicates: true })
      .select("mint");
    if (error) throw new Error(`token_rules insert: ${error.message}`);
    summary.inserted = data?.length ?? 0;
  }
  for (const t of plan.update) {
    const { data, error } = await db.from("token_rules").update(fields(t)).eq("mint", t.mint).eq("managed", "auto").eq("blocked", false).select("mint");
    if (error) throw new Error(`token_rules update: ${error.message}`);
    summary.updated += data?.length ?? 0;
  }
  if (plan.deactivate.length > 0) {
    const { data, error } = await db
      .from("token_rules")
      .update({ allowed: false, checked_at: stamp, updated_at: stamp })
      .in("mint", plan.deactivate)
      .eq("managed", "auto")
      .eq("allowed", true)
      .select("mint");
    if (error) throw new Error(`token_rules deactivate: ${error.message}`);
    summary.removed = data?.length ?? 0;
  }
  summary.allowed = summary.inserted + summary.updated;

  logger.info("tokens.refreshed", { candidates: summary.candidates, allowed: summary.allowed, inserted: summary.inserted, updated: summary.updated, removed: summary.removed, skipped: summary.skipped });
  return summary;
}
