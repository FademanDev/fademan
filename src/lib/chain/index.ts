import "server-only";
import { deskClosed, getEnv } from "@/lib/env";
import { mockChainReader } from "@/lib/chain/mock";
import { createHeliusReader } from "@/lib/chain/helius";
import { meetsMinimumHold } from "@/lib/chain/hold";
import type { ChainReader } from "@/lib/chain/types";

let reader: ChainReader | null = null;

export function getChainReader(): ChainReader {
  if (reader) return reader;
  const env = getEnv();
  reader = env.solanaProvider === "mock" ? mockChainReader : createHeliusReader(env.heliusRpcUrl as string);
  return reader;
}

/** Placeholder mint while the CA is not configured; only reachable with SOLANA_PROVIDER=mock (`deskClosed()` guards helius). */
const UNSET_MINT = "11111111111111111111111111111111";

/** True when the wallet holds at least MIN_HOLD_FADE of the configured mint (R1, re-checked at settle). */
export async function holdsMinimum(owner: string): Promise<boolean> {
  const env = getEnv();
  // Pre-launch (no mint on a real cluster): nobody meets the hold; never query a placeholder over RPC.
  if (deskClosed(env)) return false;
  const mint = env.fadeMint ?? UNSET_MINT;
  const r = getChainReader();
  const decimals = await r.getMintDecimals(mint);
  const balance = await r.getTokenBalanceRaw(owner, mint);
  return meetsMinimumHold(balance, decimals);
}

export { meetsMinimumHold } from "@/lib/chain/hold";
