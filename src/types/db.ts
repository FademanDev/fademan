/** Row shapes of the Supabase tables (snake_case, as returned by PostgREST). */
import type { CallResult, CallSource, Direction, PayoutFailKind, PayoutStatus } from "@/types/domain";

export interface WalletRow {
  address: string;
  excluded_from_pool: boolean;
  exclusion_reason: string | null;
  created_at: string;
  last_login_at: string | null;
  /** Buy import consent (0005_robinhood_v2; the brief's `pumpfun_linked_at` on Solana); null = not linked. */
  onchain_linked_at?: string | null;
}

export interface TokenRuleRow {
  mint: string;
  symbol: string;
  allowed: boolean;
  blocked: boolean;
  block_reason: string | null;
  updated_at: string;
  /** 0005: 'manual' (team, SQL Editor) or 'auto' (cron refresh-tokens). The cron never touches manual rows. */
  managed: "manual" | "auto";
  /** 0005: deepest-pair liquidity (USD) at the last automatic check; null for manual rows. */
  liq_usd: number | string | null;
  /** 0005: oldest known pair creation time at the last automatic check. */
  pair_created_at: string | null;
  /** 0005: last time refresh-tokens evaluated this row. */
  checked_at: string | null;
}

export interface CallRow {
  id: string;
  address: string;
  mint: string;
  symbol: string;
  direction: Direction;
  confidence: number | null;
  thesis: string | null;
  source: CallSource;
  source_ref: string | null;
  /** When an imported buy landed on chain (0005_robinhood_v2); null for desk calls. */
  source_created_at?: string | null;
  created_at: string;
  expires_at: string;
  mc_start: number | string;
  liq_start: number | string;
  mc_end: number | string | null;
  change_pct: number | string | null;
  result: CallResult;
  settled_at: string | null;
  price_source: string | null;
  settle_attempts: number;
  settle_error: string | null;
  settle_claim: string | null;
  settle_claimed_at: string | null;
}

export interface DailyResultRow {
  day: string;
  address: string;
  settled: number;
  wrong: number;
  right: number;
  wrong_rate: number | string;
  rank: number;
  share_pct: number | string;
  amount: number | string;
  payout_status: PayoutStatus;
  /** Transaction hash (0x + 64 hex, lowercase) = keccak256(tx_raw). */
  tx_hash: string | null;
  /** Dispenser nonce bound to this row (bigint column; PostgREST returns a number or string). */
  tx_nonce: number | string | null;
  tx_from: string | null;
  /** Signed raw transaction (0x hex), re-broadcast verbatim. */
  tx_raw: string | null;
  fail_kind: PayoutFailKind | null;
  sent_at: string | null;
  paid_at: string | null;
  attempts: number;
  last_error: string | null;
}

export interface LeaderboardRpcRow {
  rank: number;
  address: string;
  wrong: number;
  right: number;
  settled: number;
  wrong_rate: number | string;
  first_call_at: string;
  longest_wrong_streak: number;
  excluded_from_pool: boolean;
}

/** Call as exposed by the API: internal settle columns stripped, numerics as numbers. */
export interface PublicCall {
  id: string;
  address: string;
  mint: string;
  symbol: string;
  direction: Direction;
  confidence: number | null;
  thesis: string | null;
  source: CallSource;
  /** Posting time on the source platform for imported callouts; null for desk calls. */
  sourceCreatedAt: string | null;
  createdAt: string;
  expiresAt: string;
  mcStart: number;
  liqStart: number;
  mcEnd: number | null;
  changePct: number | null;
  result: CallResult;
  settledAt: string | null;
}

export const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

export function toPublicCall(r: CallRow): PublicCall {
  return {
    id: r.id,
    address: r.address,
    mint: r.mint,
    symbol: r.symbol,
    direction: r.direction,
    confidence: r.confidence,
    thesis: r.thesis,
    source: r.source,
    sourceCreatedAt: r.source_created_at ?? null,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    mcStart: Number(r.mc_start),
    liqStart: Number(r.liq_start),
    mcEnd: num(r.mc_end),
    changePct: num(r.change_pct),
    result: r.result,
    settledAt: r.settled_at,
  };
}
