/**
 * Pool exclusions for the daily distribution. Pure.
 *
 * Brief: wallets funded from one source and calling in lockstep are excluded from the pool after
 * MANUAL review before the first payout; automatic detection is unreliable and is not implemented.
 * Owner decision 2026-11-04: an excluded wallet is filtered out BEFORE the top 10 is taken, so its
 * slot is filled by the next rank and the whole pool is still distributed.
 *
 * Check order (ARCHITECTURE §6.6):
 *   1. calls on blocked mints are already absent from the aggregates (done at aggregation)
 *   2. settled < MIN_SETTLED.today → not eligible (done by rankWallets)
 *   3. excluded_from_pool → removed here
 *   4. rank  5. top N  6. shares  (distribution.ts)
 */
import type { WalletAggregate } from "@/types/domain";
import { rankWallets, type RankedRow } from "@/lib/ranking";

export interface PoolExclusion {
  address: string;
  reason: string | null;
}

export interface PoolSelection {
  /** Ranked, exclusions removed, numbered from 1. */
  eligible: RankedRow[];
  /** Wallets that would have ranked but were excluded, with the rank they would have had. */
  excluded: Array<{ address: string; reason: string | null; wouldBeRank: number }>;
}

export function selectPoolEligible(aggs: readonly WalletAggregate[], exclusions: readonly PoolExclusion[]): PoolSelection {
  const byAddress = new Map(exclusions.map((e) => [e.address, e.reason] as const));
  const full = rankWallets(aggs, "today");
  const excluded: PoolSelection["excluded"] = [];
  const kept: WalletAggregate[] = [];
  for (const row of full) {
    if (byAddress.has(row.address)) {
      excluded.push({ address: row.address, reason: byAddress.get(row.address) ?? null, wouldBeRank: row.rank });
    } else {
      kept.push(row);
    }
  }
  return { eligible: rankWallets(kept, "today"), excluded };
}
