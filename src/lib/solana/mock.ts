/**
 * Mock chain reader for Phase 1-3: no RPC. Every wallet holds 10× the minimum unless overridden.
 * Tests and local QA use `setMockBalance` / `setMockDecimals`.
 */
import { MIN_HOLD_FADE } from "@/lib/rules";
import type { SolanaReader } from "@/lib/solana/types";

const balances = new Map<string, number>();
let decimals = 6;

export function setMockBalance(owner: string, balance: number | null): void {
  if (balance === null) balances.delete(owner);
  else balances.set(owner, balance);
}
export function setMockDecimals(d: number): void {
  decimals = d;
}
export function resetMockSolana(): void {
  balances.clear();
  decimals = 6;
}

export const mockSolanaReader: SolanaReader = {
  name: "mock",
  async getTokenBalance(owner) {
    return balances.get(owner) ?? MIN_HOLD_FADE * 10;
  },
  async getMintDecimals() {
    return decimals;
  },
};
