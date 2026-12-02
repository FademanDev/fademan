/**
 * Every game-rule number lives here and nowhere else (CLAUDE.md "Konvensi code").
 * Values marked TODO(decision): T3 are still *proposals* in the brief ("usulan").
 * Pure module: no I/O, safe to import from client components for display.
 */

/** Minimum $FADE a wallet must hold to log a call and at settlement. TODO(decision): T3 [USULAN] */
export const MIN_HOLD_FADE = 10_000;

/** Calls per wallet per UTC day, all sources and results (incl. excluded, [ASUMSI] PRD R2). */
export const MAX_CALLS_PER_DAY = 5;

/** One call per token per rolling window. */
export const TOKEN_COOLDOWN_HOURS = 24;

/** A call settles at created_at + CALL_WINDOW_HOURS. */
export const CALL_WINDOW_HOURS = 24;

/** Liquidity (USD) at call time below which the call is `excluded`. TODO(decision): T3 [USULAN] */
export const MIN_LIQUIDITY_USD = 15_000;

/** |change_pct| below this fraction settles as `void` (0.005 = 0.5%). TODO(decision): T3 [USULAN] */
export const VOID_THRESHOLD = 0.005;

/** Minimum settled (right + wrong) calls to appear in Hall of Wrong / payout. */
export const MIN_SETTLED = { today: 5, week: 25, all: 100 } as const;

/** Daily airdrop pool in $FADE (token units). TODO(decision): T3 [USULAN] */
export const DAILY_POOL = 5_000_000;

/** Pool share (%) for ranks 1..10; sums to 100. TODO(decision): T3 [USULAN] */
export const SHARES_PCT = [25, 18, 13, 10, 8, 7, 6, 5, 4, 4] as const;

/** Number of paid wallets per day. */
export const TOP_N = SHARES_PCT.length;

/** Sign-in nonce lifetime. */
export const NONCE_TTL_MIN = 10;

/** Session cookie lifetime. [ASUMSI] */
export const SESSION_TTL_DAYS = 7;

export const CONFIDENCE_MIN = 50;
export const CONFIDENCE_MAX = 100;
export const CONFIDENCE_DEFAULT = 80;
export const THESIS_MAX_LEN = 80;

/** Feed shows at most this many items (template). */
export const FEED_LIMIT = 30;

/** "Most faded token today" needs at least this many settled calls on the token. [ASUMSI] */
export const MOST_FADED_MIN_CALLS = 3;

/** Settlement job tuning. [ASUMSI] */
export const SETTLE_BATCH_SIZE = 200;
export const PRICE_CACHE_MS = 60_000;
/** After this many failed settle attempts (5-minute cadence → 1 hour) the call is flagged for manual review, still `open`. */
export const SETTLE_MAX_ATTEMPTS = 12;

/** Payout retries: `failed` rows are retried at 00:35 UTC while attempts < this. [ASUMSI] */
export const PAYOUT_MAX_ATTEMPTS = 3;
/** A `sent` transfer not confirmed after this long is marked `failed`. [ASUMSI] */
export const PAYOUT_CONFIRM_TIMEOUT_MS = 2 * 60_000;

/** Rate limits as { limit, windowMs }. [ASUMSI] except newsletter (PRD F9: 5 / 10 min). */
export const RATE_LIMITS = {
  nonce_ip: { limit: 30, windowMs: 10 * 60_000 },
  nonce_address: { limit: 10, windowMs: 10 * 60_000 },
  verify_ip: { limit: 30, windowMs: 10 * 60_000 },
  verify_address: { limit: 10, windowMs: 10 * 60_000 },
  calls_address: { limit: 10, windowMs: 60_000 },
  link_address: { limit: 10, windowMs: 10 * 60_000 },
  newsletter_ip: { limit: 5, windowMs: 10 * 60_000 },
} as const;
export type RateLimitKey = keyof typeof RATE_LIMITS;

/**
 * Outside call import (F6; Robinhood Chain 2026-11-14, Elysium 2026-12-03): buys from linked wallets, read from the chain RPC.
 * The import cron runs every IMPORT_INTERVAL_MIN; a buy older than IMPORT_MAX_LAG_MIN when first seen is skipped,
 * because mc_start is read at import time (DexScreener has no historical market cap). TODO(decision): T3 [ASUMSI]
 */
export const IMPORT_INTERVAL_MIN = 15;
export const IMPORT_MAX_LAG_MIN = 60;
/** /api/stats flags the import as degraded when no successful run happened for this long. [ASUMSI] */
export const IMPORT_DEGRADED_AFTER_MIN = 60;

/**
 * RPC log scan of the buy import (src/lib/callouts/rpc.ts). Elysium makes a block every ≈0.1 s (≈36,000 blocks per hour,
 * measured 2026-12-03), so the 60-minute window (IMPORT_MAX_LAG_MIN) is ≈36,000 blocks. The public Elysium RPC accepted
 * `eth_getLogs` with a recipient filter and no contract filter over 100,000 blocks (2026-12-03), so one 40,000-block
 * chunk covers a normal run. Other providers have other limits, so a refused range is halved down to the minimum.
 * (Robinhood Chain, 2026-11-14: 30,000-block cap, chunk was 20,000.) All [ASUMSI].
 */
export const IMPORT_RPC_CHUNK_BLOCKS = 40_000;
export const IMPORT_RPC_MIN_CHUNK_BLOCKS = 500;
/** Chunks walked back from the latest block per run; a longer window is cut short with a warning. */
export const IMPORT_RPC_MAX_CHUNKS = 12;
/** Linked wallets OR-ed into one `eth_getLogs` recipient filter. */
export const IMPORT_RPC_WALLETS_PER_QUERY = 100;
/** Transactions inspected per run (newest first); the rest is logged and left for the next run. */
export const IMPORT_RPC_MAX_TX = 100;
/**
 * Newest transactions inspected per linked wallet per run, picked round-robin across wallets (callouts/buys.ts
 * pickCandidates). Elysium has bot wallets with ≈20,000 transfers per hour (2026-12-03); without a per-wallet quota one
 * of them would use the whole IMPORT_RPC_MAX_TX and starve every other linked wallet. [ASUMSI]
 */
export const IMPORT_RPC_MAX_TX_PER_WALLET = 10;
/** Receipts read in parallel. Sequential reads took ≈0.6 s per transaction on the public RPC (measured 2026-11-14). */
export const IMPORT_RPC_CONCURRENCY = 8;

/** A buy from a linked wallet counts as an UP call only from this USD value: filters dust/bot swaps that would eat the 5 daily calls (owner: $25 on 2026-11-09, lowered to $5 on 2026-11-10). TODO(decision): T3 */
export const MIN_BUY_USD = 5;

/**
 * Fast test rules (TEST_RULES=1, owner decision 2026-11-09): only while PAYOUT_MODE=dry_run (env.ts), shown as
 * "Test rules" in the Hall of Wrong, and removed before launch (DEPLOY-CHECKLIST). Production rules are untouched.
 */
export const TEST_RULE_VALUES = {
  callWindowHours: 1,
  tokenCooldownHours: 1,
  minLiquidityUsd: 1_000,
  minSettledToday: 2,
} as const;

export interface EffectiveRules {
  callWindowHours: number;
  tokenCooldownHours: number;
  minLiquidityUsd: number;
  minSettled: { today: number; week: number; all: number };
  testRules: boolean;
}

/** The numbers the server applies right now. Pure. */
export function effectiveRules(testRules: boolean): EffectiveRules {
  if (!testRules) {
    return {
      callWindowHours: CALL_WINDOW_HOURS,
      tokenCooldownHours: TOKEN_COOLDOWN_HOURS,
      minLiquidityUsd: MIN_LIQUIDITY_USD,
      minSettled: { ...MIN_SETTLED },
      testRules: false,
    };
  }
  return {
    callWindowHours: TEST_RULE_VALUES.callWindowHours,
    tokenCooldownHours: TEST_RULE_VALUES.tokenCooldownHours,
    minLiquidityUsd: TEST_RULE_VALUES.minLiquidityUsd,
    minSettled: { ...MIN_SETTLED, today: TEST_RULE_VALUES.minSettledToday },
    testRules: true,
  };
}

/**
 * Automatic Call Desk token list (docs/PLAN-AUTO-TOKEN-LIST.md v0.4, owner decision 2026-11-10: T5 = combined).
 * Daily cron refresh-tokens writes `token_rules.managed = 'auto'` rows; manual rows and the blocklist are never touched.
 * Not affected by TEST_RULES. TODO(decision): T5 (Bimo has to confirm the combined list before launch)
 */
/** Deepest-pair liquidity (USD) a token needs to enter the automatic list (same as R5). TODO(decision): T5 [USULAN] */
export const AUTO_TOKEN_MIN_LIQUIDITY_USD = 15_000;
/** Age of the oldest known pair; anti fresh launch / rug. TODO(decision): T5 [USULAN] */
export const AUTO_TOKEN_MIN_AGE_HOURS = 24;
/** Maximum automatic tokens, deepest liquidity first, so the Call Desk dropdown stays readable. TODO(decision): T5 [USULAN] */
export const AUTO_TOKEN_MAX = 30;
/** Trending DexScreener metas read per run (the plan's sample used the top 10). [ASUMSI] */
export const AUTO_TOKEN_META_LIMIT = 10;
/** FADEMAN activity window: mints called or bought by players in the last N days. [ASUMSI] */
export const AUTO_TOKEN_ACTIVITY_DAYS = 7;
/** Mints with no pairCreatedAt in the batch answer get at most this many token-pairs re-checks per run. [ASUMSI] */
export const AUTO_TOKEN_AGE_RECHECK_MAX = 10;
