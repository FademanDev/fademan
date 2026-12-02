/** Enumerations exactly as in docs/FADEMAN-Dev-Brief.md "Model data". Table/column names are snake_case. */

export type Direction = "up" | "down";
export type CallResult = "open" | "right" | "wrong" | "void" | "excluded" | "disqualified";
/**
 * Robinhood Chain v2 (2026-11-14) and Elysium (2026-12-03): `onchain` = buys from a linked wallet read from the chain RPC
 * (ERC-20 Transfer logs). pump.fun and Axiom sources do not exist on this chain.
 */
export type CallSource = "desk" | "onchain";
export type NoncePurpose = "login" | "link_onchain";
export type PayoutStatus = "pending" | "sent" | "confirmed" | "failed" | "dry_run";
/** Why a payout is `failed` (ADR-15, nonce-bound). `timeout` and `nonce_conflict` are terminal (manual review). */
export type PayoutFailKind = "send" | "timeout" | "reverted" | "nonce_conflict";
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
