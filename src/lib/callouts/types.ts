/**
 * Outside calls (F6; Robinhood Chain 2026-11-14, Elysium 2026-12-03): buys from linked wallets, read from the chain RPC.
 * A source only supplies candidates; ranking, Wrong Score and payouts are always computed from our `calls` table,
 * and mc_start always comes from our price adapter, never from the outside platform (brief F6). Pure types.
 */

/** One outside call candidate, normalised. Addresses are 0x and lowercase. */
export interface ExternalCallout {
  /** Stable id on the source (`txHash:token` for a buy); stored in calls.source_ref. */
  ref: string;
  /** Caller wallet (0x, lowercase). */
  wallet: string;
  /** Token contract (0x, lowercase). */
  token: string;
  /** When the buy landed (block time). */
  postedAt: Date;
  /** Symbol shown by the source, used only when our price source has none. */
  symbolHint?: string | null;
  /** Token units bought (buys only); valued with the market price against MIN_BUY_USD. */
  amount?: number | null;
}

export interface FetchCalloutsInput {
  /** Linked wallets (0x, lowercase). Sources ignore everyone else. */
  wallets: readonly string[];
  /** Earliest posting time worth returning. */
  since: Date;
  now: Date;
}

export interface CalloutSource {
  readonly name: string;
  fetch(input: FetchCalloutsInput): Promise<ExternalCallout[]>;
}
