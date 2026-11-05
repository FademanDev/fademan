/** Pure minimum-hold rule (R1): raw balance vs MIN_HOLD_FADE scaled by the token's decimals. */
import { parseUnits } from "viem";
import { MIN_HOLD_FADE } from "@/lib/rules";

export function minimumHoldRaw(decimals: number): bigint {
  return parseUnits(String(MIN_HOLD_FADE), decimals);
}

export function meetsMinimumHold(balanceRaw: bigint, decimals: number): boolean {
  return balanceRaw >= minimumHoldRaw(decimals);
}
