/** Pure minimum-hold rule (R1): raw balance vs MIN_HOLD_FADE scaled by the token's decimals. */
import { MIN_HOLD_FADE } from "@/lib/rules";

export function minimumHoldRaw(decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 30) throw new RangeError("invalid decimals");
  return BigInt(MIN_HOLD_FADE) * 10n ** BigInt(decimals);
}

export function meetsMinimumHold(balanceRaw: bigint, decimals: number): boolean {
  return balanceRaw >= minimumHoldRaw(decimals);
}
