import { afterEach, describe, expect, it } from "vitest";
import { meetsMinimumHold, minimumHoldRaw } from "@/lib/chain/hold";
import { mockChainReader, resetMockChain, setMockBalance, setMockDecimals } from "@/lib/chain/mock";
import { MIN_HOLD_FADE } from "@/lib/rules";
import { addr } from "./helpers/solana";

const A = addr(3);
const MINT = addr(4);
const raw = (units: number, d: number) => BigInt(units) * 10n ** BigInt(d);

describe("minimum hold (R1) in raw units", () => {
  it("scales MIN_HOLD_FADE by the mint decimals", () => {
    expect(minimumHoldRaw(6)).toBe(raw(MIN_HOLD_FADE, 6));
    expect(meetsMinimumHold(raw(10_000, 6), 6)).toBe(true);
    expect(meetsMinimumHold(raw(10_000, 6) - 1n, 6)).toBe(false);
    expect(meetsMinimumHold(raw(10_000, 6), 9)).toBe(false);
    expect(() => minimumHoldRaw(-1)).toThrow();
  });
});

describe("mock chain reader", () => {
  afterEach(() => resetMockChain());
  it("defaults to 10× the minimum with 6 decimals (pump.fun mints use 6)", async () => {
    expect(await mockChainReader.getMintDecimals(MINT)).toBe(6);
    expect(await mockChainReader.getTokenBalanceRaw(A, MINT)).toBe(raw(MIN_HOLD_FADE * 10, 6));
  });
  it("overrides are exact-case and respect the decimals in force", async () => {
    setMockBalance(A, 9_999);
    expect(meetsMinimumHold(await mockChainReader.getTokenBalanceRaw(A, MINT), 6)).toBe(false);
    expect(meetsMinimumHold(await mockChainReader.getTokenBalanceRaw(A.toLowerCase(), MINT), 6)).toBe(true); // different key
    setMockBalance(A, null);
    setMockDecimals(9);
    expect(await mockChainReader.getTokenBalanceRaw(A, MINT)).toBe(raw(MIN_HOLD_FADE * 10, 9));
  });
});
