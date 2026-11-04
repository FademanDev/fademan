/**
 * Wrong Score, verdict, streak, crowd accuracy. Pure functions, no I/O.
 * Formulas from docs/FADEMAN-Dev-Brief.md "Wrong Score"; verdict copy verbatim from the template (DESIGN_SYSTEM.md §9).
 * The SQL counterparts in supabase/migrations must return the same values on the same fixtures.
 */
import type { MascotPose, SettledCall } from "@/types/domain";

export type VerdictKey = "inverse" | "contrarian" | "coinflip" | "competent";
export type MascotState = "idle" | "react" | "talk" | "win" | "lose";

export interface Verdict {
  key: VerdictKey;
  title: string;
  line: string;
  pose: MascotPose;
  state: MascotState;
  /** Lower bound of the wrong-rate band, as a fraction. */
  minRate: number;
}

/** Bands from the template JS (lines 678-683), highest first. */
export const VERDICTS: readonly Verdict[] = [
  { key: "inverse", minRate: 0.8, title: "Certified Inverse Indicator", line: "The desk fades you by default. Please never change.", pose: "paper", state: "win" },
  { key: "contrarian", minRate: 0.6, title: "Reliable Contrarian Signal", line: "Wrong often enough that people should be taking notes.", pose: "confident", state: "win" },
  { key: "coinflip", minRate: 0.4, title: "Coin Flip in a Suit", line: "Half right, half wrong. The market cannot read you yet.", pose: "waiting", state: "idle" },
  { key: "competent", minRate: 0, title: "Dangerously Competent", line: "You are right too often for this building. Security has been notified.", pose: "analyst", state: "lose" },
];

/** settled = right + wrong (void/excluded/disqualified never counted). [ASUMSI] PRD F4 */
export function settledCount(wrong: number, right: number): number {
  return wrong + right;
}

/** wrong / (wrong + right); null when nothing settled. */
export function wrongRate(wrong: number, right: number): number | null {
  const settled = settledCount(wrong, right);
  if (settled <= 0) return null;
  return wrong / settled;
}

/** score = min(100, round(wrong_rate × 90 + min(settled, 50) / 5)); null when nothing settled. */
export function wrongScore(wrong: number, right: number): number | null {
  const rate = wrongRate(wrong, right);
  if (rate === null) return null;
  const settled = settledCount(wrong, right);
  return Math.min(100, Math.round(rate * 90 + Math.min(settled, 50) / 5));
}

/** Verdict for a wrong rate (fraction 0..1). */
export function verdictFor(rate: number): Verdict {
  for (const v of VERDICTS) if (rate >= v.minRate) return v;
  return VERDICTS[VERDICTS.length - 1];
}

/** Gauge colour token for a score (template line 704). */
export function gaugeTone(score: number): "wrong" | "brass" | "right" {
  if (score >= 60) return "wrong";
  if (score >= 40) return "brass";
  return "right";
}

/** Wrong rate as a whole-number percent string for display, e.g. "84.8". */
export function ratePct(rate: number, digits = 1): string {
  return (rate * 100).toFixed(digits);
}

/** Share text, template line 706, verbatim. */
export function shareText(score: number, verdictTitle: string, rate: number): string {
  return `Fademan gave me a Wrong Score of ${score}/100: "${verdictTitle}". ${(rate * 100).toFixed(0)}% of my calls settled wrong. Fade me accordingly.`;
}

export function shareUrl(score: number, verdictTitle: string, rate: number): string {
  return `https://x.com/intent/tweet?text=${encodeURIComponent(shareText(score, verdictTitle, rate))}`;
}

/** Longest run of consecutive `wrong` results, calls ordered by settled_at ascending. [ASUMSI] ARCHITECTURE §6.4 */
export function longestWrongStreak(calls: readonly Pick<SettledCall, "result" | "settledAt">[]): number {
  const ordered = [...calls].sort((a, b) => a.settledAt.localeCompare(b.settledAt));
  let best = 0;
  let run = 0;
  for (const c of ordered) {
    if (c.result === "wrong") {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}

/**
 * Symbol with the most `wrong` calls; ties → higher per-token wrong rate; ties → most recent settle. [ASUMSI]
 * Returns null when there are no wrong calls.
 */
export function mostWrongAbout(calls: readonly Pick<SettledCall, "symbol" | "result" | "settledAt">[]): string | null {
  const stats = new Map<string, { wrong: number; total: number; last: string }>();
  for (const c of calls) {
    const s = stats.get(c.symbol) ?? { wrong: 0, total: 0, last: "" };
    s.total += 1;
    if (c.result === "wrong") s.wrong += 1;
    if (c.settledAt > s.last) s.last = c.settledAt;
    stats.set(c.symbol, s);
  }
  let bestSymbol: string | null = null;
  let best: { wrong: number; total: number; last: string } | null = null;
  for (const [symbol, s] of stats) {
    if (s.wrong === 0) continue;
    if (
      best === null ||
      s.wrong > best.wrong ||
      (s.wrong === best.wrong && s.wrong / s.total > best.wrong / best.total) ||
      (s.wrong === best.wrong && s.wrong / s.total === best.wrong / best.total && s.last > best.last)
    ) {
      best = s;
      bestSymbol = symbol;
    }
  }
  return bestSymbol;
}

/** Crowd accuracy = right / (right + wrong); null when nothing settled in the window. */
export function crowdAccuracy(right: number, wrong: number): number | null {
  const total = right + wrong;
  return total > 0 ? right / total : null;
}

/**
 * "Most faded token today": highest wrong share among tokens with at least `minCalls` settled calls.
 * Ties → more settled calls. Returns null when no token qualifies.
 */
export function mostFadedToken(
  calls: readonly Pick<SettledCall, "symbol" | "result">[],
  minCalls: number,
): { symbol: string; wrongRate: number; settled: number } | null {
  const stats = new Map<string, { wrong: number; total: number }>();
  for (const c of calls) {
    const s = stats.get(c.symbol) ?? { wrong: 0, total: 0 };
    s.total += 1;
    if (c.result === "wrong") s.wrong += 1;
    stats.set(c.symbol, s);
  }
  let best: { symbol: string; wrongRate: number; settled: number } | null = null;
  for (const [symbol, s] of stats) {
    if (s.total < minCalls) continue;
    const r = s.wrong / s.total;
    if (best === null || r > best.wrongRate || (r === best.wrongRate && s.total > best.settled)) {
      best = { symbol, wrongRate: r, settled: s.total };
    }
  }
  return best;
}
