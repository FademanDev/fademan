/**
 * Mock chain reader for Phase 4A: no RPC. Every wallet holds 10× the minimum unless overridden.
 * Tests and local QA use `setMockBalance` / `setMockDecimals`. Keys are case-insensitive.
 */
import { parseUnits } from "viem";
import { MIN_HOLD_FADE } from "@/lib/rules";
import type { ChainReader } from "@/lib/chain/types";

const balances = new Map<string, bigint>();
let decimals = 18;

/** `units` in token units (e.g. 9_999 means 9,999 $FADE); null removes the override. */
export function setMockBalance(owner: string, units: number | null): void {
  const key = owner.toLowerCase();
  if (units === null) balances.delete(key);
  else balances.set(key, parseUnits(String(units), decimals));
}
export function setMockDecimals(d: number): void {
  decimals = d;
}
export function resetMockChain(): void {
  balances.clear();
  decimals = 18;
}

export const mockChainReader: ChainReader = {
  name: "mock",
  async getTokenBalanceRaw(owner) {
    return balances.get(owner.toLowerCase()) ?? parseUnits(String(MIN_HOLD_FADE * 10), decimals);
  },
  async getTokenDecimals() {
    return decimals;
  },
};
