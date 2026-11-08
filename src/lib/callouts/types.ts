/**
 * Outside callouts (F6 replacement, Plan A 2026-11-09, docs/PLAN-CALLOUT-IMPORT.md).
 * A source only supplies callouts; ranking, Wrong Score and payouts are always computed from our `calls` table,
 * and mc_start always comes from our price adapter, never from the outside platform (brief F6). Pure types.
 */

/** One callout as read from an outside platform, normalised. */
export interface ExternalCallout {
  /** Stable id on the source platform; stored in calls.source_ref (unique per source). */
  ref: string;
  /** Caller wallet, lowercase 0x + 40 hex. */
  wallet: string;
  /** Token contract on Robinhood Chain, lowercase 0x + 40 hex. */
  token: string;
  /** When the callout was posted on the source platform. */
  postedAt: Date;
  /** Symbol shown by the source, used only when our price source has none. */
  symbolHint?: string | null;
}

export interface FetchCalloutsInput {
  /** Linked wallets (lowercase). Sources may ignore callouts from anyone else. */
  wallets: readonly string[];
  /** Earliest posting time worth returning. */
  since: Date;
  now: Date;
}

export interface CalloutSource {
  readonly name: string;
  fetch(input: FetchCalloutsInput): Promise<ExternalCallout[]>;
}
