/**
 * Outside calls (F6, Solana edition 2026-11-09): pump.fun callouts (dormant) and buys from linked wallets (Helius).
 * A source only supplies candidates; ranking, Wrong Score and payouts are always computed from our `calls` table,
 * and mc_start always comes from our price adapter, never from the outside platform (brief F6). Pure types.
 */

/** One outside call candidate, normalised. Addresses are base58 and case-sensitive. */
export interface ExternalCallout {
  /** Stable id on the source (pump.fun callout id, or `signature:mint` for a buy); stored in calls.source_ref. */
  ref: string;
  /** Caller wallet (base58). */
  wallet: string;
  /** Token mint (base58). */
  token: string;
  /** When the callout was posted / the buy landed. */
  postedAt: Date;
  /** Symbol shown by the source, used only when our price source has none. */
  symbolHint?: string | null;
  /** Token units bought (buys only); valued with the market price against MIN_BUY_USD. */
  amount?: number | null;
}

export interface FetchCalloutsInput {
  /** Linked wallets (base58). Sources ignore everyone else. */
  wallets: readonly string[];
  /** Earliest posting time worth returning. */
  since: Date;
  now: Date;
}

export interface CalloutSource {
  readonly name: string;
  fetch(input: FetchCalloutsInput): Promise<ExternalCallout[]>;
}
