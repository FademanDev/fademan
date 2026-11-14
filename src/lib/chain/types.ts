/** Read-only chain access needed by the game (ERC-20 balance + decimals). Transfers live in payout.ts. */
import type { Address } from "viem";

export interface ChainReader {
  readonly name: "mock" | "rpc";
  /** ERC-20 `balanceOf(owner)` in raw units. 0n when the owner holds nothing. */
  getTokenBalanceRaw(owner: Address, token: Address): Promise<bigint>;
  /** ERC-20 `decimals()`; cached per token for the process lifetime. */
  getTokenDecimals(token: Address): Promise<number>;
}
