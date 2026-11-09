/**
 * Mock chain reader for local QA: no RPC. Every wallet holds 10× the minimum unless overridden.
 * Tests and local QA use `setMockBalance` / `setMockDecimals`. Keys are exact (base58 is case-sensitive).
 */
import { MIN_HOLD_FADE } from "@/lib/rules";
import type { ChainReader } from "@/lib/chain/types";

const balances = new Map<string, bigint>();
let decimals = 6;

const units = (n: number, d: number): bigint => BigInt(Math.round(n)) * 10n ** BigInt(d);

/** `amount` in token units (e.g. 9_999 means 9,999 $FADE); null removes the override. */
export function setMockBalance(owner: string, amount: number | null): void {
  if (amount === null) balances.delete(owner);
  else balances.set(owner, units(amount, decimals));
}
export function setMockDecimals(d: number): void {
  decimals = d;
}
export function resetMockChain(): void {
  balances.clear();
  decimals = 6;
}

export const mockChainReader: ChainReader = {
  name: "mock",
  async getTokenBalanceRaw(owner) {
    return balances.get(owner) ?? units(MIN_HOLD_FADE * 10, decimals);
  },
  async getMintDecimals() {
    return decimals;
  },
};
