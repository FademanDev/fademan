/** Enumerations exactly as in docs/FADEMAN-Dev-Brief.md "Model data". Table/column names are snake_case. */

export type Direction = "up" | "down";
export type CallResult = "open" | "right" | "wrong" | "void" | "excluded" | "disqualified";
/**
 * Solana edition (2026-11-09): `pumpfun` = pump.fun callouts (brief F6, dormant while pump.fun blocks servers);
 * `onchain` = buys from a linked wallet read through Helius (owner decision 2026-11-09).
 */
export type CallSource = "desk" | "pumpfun" | "onchain";
export type NoncePurpose = "login" | "link_pumpfun";
export type PayoutStatus = "pending" | "sent" | "confirmed" | "failed" | "dry_run";
/**
 * Why a payout is `failed` (Solana, blockhash-bound): `send` = could not sign/build; `reverted` = landed with an error
 * (fee spent, no transfer); `expired` = the blockhash expired and the transaction is provably not on chain. All three are
 * retryable with a NEW transaction, because none of them can still land.
 */
export type PayoutFailKind = "send" | "reverted" | "expired";
export type Period = "today" | "week" | "all";

export type MascotPose =
  | "classic"
  | "confident"
  | "analyst"
  | "crystal"
  | "hall"
  | "paper"
  | "waiting"
  | "rules"
  | "crab"
  | "rooster";

/** A settled call as needed by the pure scoring/ranking functions (subset of the `calls` row). */
export interface SettledCall {
  address: string;
  mint: string;
  symbol: string;
  direction: Direction;
  result: Extract<CallResult, "right" | "wrong">;
  /** ISO-8601 UTC */
  settledAt: string;
  /** ISO-8601 UTC */
  createdAt: string;
}

/** Per-wallet aggregate used by ranking and distribution. Only right/wrong calls on non-blocked mints are counted. */
export interface WalletAggregate {
  address: string;
  wrong: number;
  right: number;
  /** ISO-8601 UTC of the wallet's first call ever (tie-break). */
  firstCallAt: string;
  longestWrongStreak: number;
}
