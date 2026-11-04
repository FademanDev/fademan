import { describe, expect, it } from "vitest";
import { decideResult, initialResult, isVoid } from "@/lib/settle";
import { MIN_LIQUIDITY_USD, VOID_THRESHOLD } from "@/lib/rules";

const live = (mc: number, liq = 100_000) => ({ kind: "live" as const, mc, liq });

describe("decideResult (brief settlement rules)", () => {
  it("AC3.2: +0.4% → void; +0.5% UP → right; -0.5% UP → wrong", () => {
    expect(decideResult({ direction: "up", mcStart: 1000, market: live(1004), holdsMinimum: true }).result).toBe("void");
    expect(decideResult({ direction: "up", mcStart: 1000, market: live(1005), holdsMinimum: true }).result).toBe("right");
    expect(decideResult({ direction: "up", mcStart: 1000, market: live(995), holdsMinimum: true }).result).toBe("wrong");
  });
  it("DOWN wins on a drop and loses on a rise", () => {
    expect(decideResult({ direction: "down", mcStart: 1000, market: live(900), holdsMinimum: true }).result).toBe("right");
    expect(decideResult({ direction: "down", mcStart: 1000, market: live(1100), holdsMinimum: true }).result).toBe("wrong");
  });
  it("records mc_end and change_pct as a fraction", () => {
    const d = decideResult({ direction: "up", mcStart: 1000, market: live(1123), holdsMinimum: true });
    expect(d).toMatchObject({ result: "right", mcEnd: 1123, changePct: 0.123, deadToken: false });
  });
  it("AC3.3: balance below minimum → disqualified, beats every other outcome", () => {
    const d = decideResult({ direction: "up", mcStart: 1000, market: live(2000), holdsMinimum: false });
    expect(d.result).toBe("disqualified");
    expect(d).toMatchObject({ mcEnd: 2000 });
  });
  it("dead token (no live quote) settles on last known mc: UP wrong, DOWN right [ASUMSI]", () => {
    const dead = { kind: "dead" as const, lastKnownMc: 800 };
    expect(decideResult({ direction: "up", mcStart: 1000, market: dead, holdsMinimum: true })).toMatchObject({ result: "wrong", mcEnd: 800, deadToken: true });
    expect(decideResult({ direction: "down", mcStart: 1000, market: dead, holdsMinimum: true })).toMatchObject({ result: "right", deadToken: true });
    // even a rise on a dead token counts UP as wrong
    expect(decideResult({ direction: "up", mcStart: 1000, market: { kind: "dead", lastKnownMc: 5000 }, holdsMinimum: true }).result).toBe("wrong");
  });
  it("zero liquidity on a live quote is treated as dead", () => {
    expect(decideResult({ direction: "up", mcStart: 1000, market: live(1500, 0), holdsMinimum: true })).toMatchObject({ result: "wrong", deadToken: true });
  });
  it("no price at all → stays open for the next run", () => {
    expect(decideResult({ direction: "up", mcStart: 1000, market: { kind: "dead", lastKnownMc: null }, holdsMinimum: true })).toEqual({ result: "open", reason: "no_price" });
  });
  it("void threshold is the rules.ts constant", () => {
    expect(isVoid(VOID_THRESHOLD - 1e-9)).toBe(true);
    expect(isVoid(VOID_THRESHOLD)).toBe(false);
    expect(isVoid(-VOID_THRESHOLD)).toBe(false);
  });
});

describe("initialResult at submit", () => {
  it("below minimum liquidity → excluded, otherwise open", () => {
    expect(initialResult(MIN_LIQUIDITY_USD - 1, MIN_LIQUIDITY_USD)).toBe("excluded");
    expect(initialResult(MIN_LIQUIDITY_USD, MIN_LIQUIDITY_USD)).toBe("open");
  });
});
