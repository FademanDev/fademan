/**
 * Settlement decision for one call. Pure; the cron supplies market data and balance.
 * Rules: docs/FADEMAN-Dev-Brief.md "Settlement (T+24 jam)", PRD F3, ARCHITECTURE §6.3.
 * Priority: disqualified > dead token > void > right/wrong.
 */
import type { CallResult, Direction } from "@/types/domain";
import { VOID_THRESHOLD } from "@/lib/rules";

/** What the price adapter returned for the mint at settle time. */
export type MarketAtSettle =
  /** Live market data. `liq` 0 means the token is dead/unlisted. */
  | { kind: "live"; mc: number; liq: number }
  /** No live quote; the adapter could still provide the last known market cap. */
  | { kind: "dead"; lastKnownMc: number | null };

export interface SettleInput {
  direction: Direction;
  mcStart: number;
  market: MarketAtSettle;
  /** Wallet still holds at least MIN_HOLD_FADE at settle time. */
  holdsMinimum: boolean;
}

export type SettleDecision =
  | { result: Extract<CallResult, "right" | "wrong" | "void" | "disqualified">; mcEnd: number | null; changePct: number | null; deadToken: boolean }
  /** Could not settle this run (no price at all); leave `open`, retry next run. */
  | { result: "open"; reason: "no_price" };

export function changePct(mcStart: number, mcEnd: number): number {
  return (mcEnd - mcStart) / mcStart;
}

export function isVoid(change: number, threshold: number = VOID_THRESHOLD): boolean {
  return Math.abs(change) < threshold;
}

export function directionWins(direction: Direction, change: number): boolean {
  return direction === "up" ? change > 0 : change < 0;
}

export function decideResult(input: SettleInput): SettleDecision {
  const { direction, mcStart, market } = input;

  // Resolve mc_end first so even a disqualified call records the price it would have settled at.
  let mcEnd: number | null;
  let deadToken: boolean;
  if (market.kind === "live" && market.liq > 0 && market.mc > 0) {
    mcEnd = market.mc;
    deadToken = false;
  } else if (market.kind === "live") {
    // liquidity zero or mc zero: treat as dead, settle on whatever mc we have
    mcEnd = market.mc > 0 ? market.mc : null;
    deadToken = true;
  } else {
    mcEnd = market.lastKnownMc;
    deadToken = true;
  }

  if (!input.holdsMinimum) {
    return {
      result: "disqualified",
      mcEnd,
      changePct: mcEnd !== null && mcStart > 0 ? changePct(mcStart, mcEnd) : null,
      deadToken,
    };
  }

  if (mcEnd === null || mcStart <= 0) {
    // Dead token with no last known mc, or corrupt mc_start: cannot grade, retry later / manual review.
    return { result: "open", reason: "no_price" };
  }

  const change = changePct(mcStart, mcEnd);

  if (deadToken) {
    // Brief: dead / zero-liquidity tokens are graded on the last available mc; UP becomes wrong.
    // [ASUMSI] DOWN on a dead token becomes right.
    return { result: direction === "up" ? "wrong" : "right", mcEnd, changePct: change, deadToken: true };
  }

  if (isVoid(change)) return { result: "void", mcEnd, changePct: change, deadToken: false };

  return { result: directionWins(direction, change) ? "right" : "wrong", mcEnd, changePct: change, deadToken: false };
}

/** Result assigned at submit/import time from liquidity. */
export function initialResult(liqStart: number, minLiquidity: number): Extract<CallResult, "open" | "excluded"> {
  return liqStart < minLiquidity ? "excluded" : "open";
}
