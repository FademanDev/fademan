/** Enumerations exactly as in docs/FADEMAN-Dev-Brief.md "Model data". Table/column names are snake_case. */

export type Direction = "up" | "down";
export type CallResult = "open" | "right" | "wrong" | "void" | "excluded" | "disqualified";
export type CallSource = "desk" | "pumpfun";
export type NoncePurpose = "login" | "link_pumpfun";
export type PayoutStatus = "pending" | "sent" | "confirmed" | "failed" | "dry_run";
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
