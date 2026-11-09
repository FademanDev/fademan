/**
 * Hall of Wrong ranking and UTC period helpers. Pure.
 * Order: wrong_rate DESC, settled DESC, first_call_at ASC (brief "Hall of Wrong"); minimum settled per period (rules.ts).
 */
import type { Period, WalletAggregate } from "@/types/domain";
import { MIN_SETTLED } from "@/lib/rules";
import { settledCount, wrongRate } from "@/lib/score";

export interface RankedRow extends WalletAggregate {
  rank: number;
  settled: number;
  wrongRate: number;
}

export function compareWallets(a: RankedRow, b: RankedRow): number {
  if (b.wrongRate !== a.wrongRate) return b.wrongRate - a.wrongRate;
  if (b.settled !== a.settled) return b.settled - a.settled;
  return a.firstCallAt.localeCompare(b.firstCallAt);
}

/** Filter by the period's minimum settled calls, sort, and number from 1. */
export function rankWallets(aggs: readonly WalletAggregate[], period: Period, minSettled: Readonly<Record<Period, number>> = MIN_SETTLED): RankedRow[] {
  const min = minSettled[period];
  const rows: RankedRow[] = [];
  for (const a of aggs) {
    const settled = settledCount(a.wrong, a.right);
    const rate = wrongRate(a.wrong, a.right);
    if (rate === null || settled < min) continue;
    rows.push({ ...a, rank: 0, settled, wrongRate: rate });
  }
  rows.sort(compareWallets);
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

/** Position of `address` in a ranking, or null if not ranked. */
export function rankOf(rows: readonly RankedRow[], address: string): number | null {
  const row = rows.find((r) => r.address === address);
  return row ? row.rank : null;
}

// ---- UTC time helpers -------------------------------------------------------

/** 'YYYY-MM-DD' of a date in UTC. */
export function utcDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 00:00:00 UTC of the day containing `d`. */
export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Monday 00:00 UTC of the ISO week containing `d`. */
export function startOfUtcWeek(d: Date): Date {
  const day = startOfUtcDay(d);
  const dow = day.getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7; // days since Monday
  return new Date(day.getTime() - back * 86_400_000);
}

/** Inclusive start of a period at `now`; null for all-time. */
export function periodStart(period: Period, now: Date): Date | null {
  if (period === "today") return startOfUtcDay(now);
  if (period === "week") return startOfUtcWeek(now);
  return null;
}

/** Next 00:00 UTC strictly after `now`. */
export function nextDistributionAt(now: Date): Date {
  return new Date(startOfUtcDay(now).getTime() + 86_400_000);
}

/** The UTC day the distribute job snapshots: the day before the run. */
export function snapshotDayFor(runAt: Date): string {
  return utcDayKey(new Date(startOfUtcDay(runAt).getTime() - 86_400_000));
}

/** Fraction of the current UTC day elapsed, 0..1 (gauge in Next distribution). */
export function dayProgress(now: Date): number {
  return (now.getTime() - startOfUtcDay(now).getTime()) / 86_400_000;
}
