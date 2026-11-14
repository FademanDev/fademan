/**
 * Daily distribution: pool shares, snapshot rows, payout state machine, raw amounts. Pure.
 * Rules: brief "Distribusi airdrop harian", PRD F7, ARCHITECTURE §4.5, §4.10, §6.6.
 * Idempotency at the DB: PK (day, address); here: buildSnapshot is deterministic and
 * payoutTransition only allows the documented state changes.
 */
import type { PayoutFailKind, PayoutStatus, WalletAggregate } from "@/types/domain";
import type { PayoutMode } from "@/lib/env-types";
import { DAILY_POOL, PAYOUT_MAX_ATTEMPTS, SHARES_PCT, TOP_N } from "@/lib/rules";
import { selectPoolEligible, type PoolExclusion } from "@/lib/antisybil";

/** Share (%) for a 1-based rank; 0 outside the top N. */
export function sharePct(rank: number): number {
  if (!Number.isInteger(rank) || rank < 1 || rank > TOP_N) return 0;
  return SHARES_PCT[rank - 1];
}

/** Token-unit amount for a rank from a pool. */
export function amountFor(rank: number, pool: number = DAILY_POOL): number {
  return (pool * sharePct(rank)) / 100;
}

/** Sum of shares must be exactly 100 (guards against a bad edit in rules.ts). */
export function sharesSum(): number {
  return SHARES_PCT.reduce((a, b) => a + b, 0);
}

export interface SnapshotRow {
  day: string;
  address: string;
  settled: number;
  wrong: number;
  right: number;
  wrong_rate: number;
  rank: number;
  share_pct: number;
  amount: number;
  payout_status: PayoutStatus;
}

export function initialPayoutStatus(mode: PayoutMode): PayoutStatus {
  return mode === "dry_run" ? "dry_run" : "pending";
}

/** Top N rows for `day` from the day's aggregates, after manual pool exclusions. */
export function buildSnapshot(
  day: string,
  aggs: readonly WalletAggregate[],
  exclusions: readonly PoolExclusion[],
  opts: { pool?: number; payoutMode: PayoutMode },
): SnapshotRow[] {
  const pool = opts.pool ?? DAILY_POOL;
  const { eligible } = selectPoolEligible(aggs, exclusions);
  return eligible.slice(0, TOP_N).map((r) => ({
    day,
    address: r.address,
    settled: r.settled,
    wrong: r.wrong,
    right: r.right,
    wrong_rate: r.wrongRate,
    rank: r.rank,
    share_pct: sharePct(r.rank),
    amount: amountFor(r.rank, pool),
    payout_status: initialPayoutStatus(opts.payoutMode),
  }));
}

/** amount × 10^decimals as an exact integer (no float multiplication of large values). */
export function rawAmount(amount: number, decimals: number): bigint {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("amount must be a non-negative finite number");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error("decimals out of range");
  const [intPart, fracPart = ""] = amount.toString().includes("e")
    ? amount.toFixed(decimals).split(".")
    : amount.toString().split(".");
  const frac = (fracPart + "0".repeat(decimals)).slice(0, decimals);
  if (fracPart.length > decimals) throw new Error("amount has more fractional digits than the mint allows");
  return BigInt(intPart + frac);
}

export type PayoutEvent = "send_ok" | "send_failed" | "confirmed" | "reverted" | "nonce_conflict" | "rebroadcast" | "confirm_timeout" | "retry";

/** Fail kinds that may go back to pending (ADR-13). `timeout` and `nonce_conflict` are terminal. */
export const RETRYABLE_FAIL_KINDS: readonly PayoutFailKind[] = ["send", "reverted"];

/**
 * pending → sent (send_ok) | failed (send_failed)
 * sent → sent (rebroadcast, same raw tx) | confirmed (confirmed) | failed (reverted | nonce_conflict | confirm_timeout)
 * failed → pending (retry, only for fail_kind send|reverted and while attempts < PAYOUT_MAX_ATTEMPTS)
 * confirmed, dry_run → terminal
 */
export function payoutTransition(status: PayoutStatus, event: PayoutEvent, attempts: number, failKind: PayoutFailKind | null = null): PayoutStatus {
  switch (status) {
    case "pending":
      if (event === "send_ok") return "sent";
      if (event === "send_failed") return "failed";
      break;
    case "sent":
      if (event === "confirmed") return "confirmed";
      if (event === "rebroadcast") return "sent";
      if (event === "reverted" || event === "nonce_conflict" || event === "confirm_timeout") return "failed";
      break;
    case "failed":
      if (event === "retry" && failKind !== null && RETRYABLE_FAIL_KINDS.includes(failKind) && attempts < PAYOUT_MAX_ATTEMPTS) return "pending";
      break;
    case "confirmed":
    case "dry_run":
      break;
  }
  throw new Error(`invalid payout transition: ${status} --${event}--> (attempts=${attempts}, fail_kind=${failKind ?? "none"})`);
}

/** A row needs a (first) transfer only when pending; sent rows are checked or re-broadcast verbatim, never re-signed. */
export function needsTransfer(status: PayoutStatus): boolean {
  return status === "pending";
}
