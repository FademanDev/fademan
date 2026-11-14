import "server-only";
import type { Address } from "viem";
import { deskClosed, getEnv } from "@/lib/env";
import { mockChainReader } from "@/lib/chain/mock";
import { createRpcReader } from "@/lib/chain/rpc";
import { meetsMinimumHold } from "@/lib/chain/hold";
import type { ChainReader } from "@/lib/chain/types";

let reader: ChainReader | null = null;

export function getChainReader(): ChainReader {
  if (reader) return reader;
  const env = getEnv();
  reader = env.chainProvider === "mock" ? mockChainReader : createRpcReader(env.chainRpcUrl as string, env.chainId);
  return reader;
}

/** Placeholder token while T2 is undecided; only reachable with CHAIN_PROVIDER=mock (`deskClosed()` guards rpc). */
const UNSET_TOKEN: Address = "0x0000000000000000000000000000000000000000";

/** True when the wallet holds at least MIN_HOLD_FADE of the configured token (R1, re-checked at settle). */
export async function holdsMinimum(owner: string): Promise<boolean> {
  const env = getEnv();
  // Pre-launch (no token on a real chain): nobody meets the hold; never query the zero address over RPC.
  if (deskClosed(env)) return false;
  const token = env.fadeToken ?? UNSET_TOKEN;
  const r = getChainReader();
  const decimals = await r.getTokenDecimals(token);
  const balance = await r.getTokenBalanceRaw(owner as Address, token);
  return meetsMinimumHold(balance, decimals);
}

export { meetsMinimumHold } from "@/lib/chain/hold";
