import "server-only";
import { getEnv } from "@/lib/env";
import { mockSolanaReader } from "@/lib/solana/mock";
import { createHeliusReader } from "@/lib/solana/helius";
import type { SolanaReader } from "@/lib/solana/types";
import { MIN_HOLD_FADE } from "@/lib/rules";

let reader: SolanaReader | null = null;

export function getSolanaReader(): SolanaReader {
  if (reader) return reader;
  const env = getEnv();
  reader = env.solanaProvider === "mock" ? mockSolanaReader : createHeliusReader(env.heliusRpcUrl as string);
  return reader;
}

/** True when the wallet holds at least MIN_HOLD_FADE of the configured mint. With no mint configured (T2, mock only) the check passes via the mock. */
export async function holdsMinimum(owner: string): Promise<boolean> {
  const env = getEnv();
  const mint = env.fadeMint ?? "";
  const balance = await getSolanaReader().getTokenBalance(owner, mint);
  return balance >= MIN_HOLD_FADE;
}
