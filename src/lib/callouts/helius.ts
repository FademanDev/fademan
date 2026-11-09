/**
 * Buys from linked wallets read through Helius (standard Solana JSON-RPC: getSignaturesForAddress + getParsedTransactions).
 * Official API with a key; no scraping. Owner decision 2026-11-09 after pump.fun started answering a Cloudflare
 * challenge to non-browser clients. Server only.
 */
import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/log";
import { detectBuys, type ParsedTxLike } from "@/lib/callouts/buys";
import type { CalloutSource, ExternalCallout, FetchCalloutsInput } from "@/lib/callouts/types";

/** Signatures read per wallet per run. A wallet with more transactions inside the lag window loses the oldest. [ASUMSI] */
export const SIGNATURES_PER_WALLET = 25;

export async function fetchBuys(connection: Connection, input: FetchCalloutsInput): Promise<ExternalCallout[]> {
  const sinceSec = Math.floor(input.since.getTime() / 1000);
  const out: ExternalCallout[] = [];
  for (const wallet of input.wallets) {
    const sigs = await connection.getSignaturesForAddress(new PublicKey(wallet), { limit: SIGNATURES_PER_WALLET }, "confirmed");
    const fresh = sigs.filter((s) => s.err === null && typeof s.blockTime === "number" && s.blockTime >= sinceSec).map((s) => s.signature);
    if (sigs.length === SIGNATURES_PER_WALLET && fresh.length === SIGNATURES_PER_WALLET) logger.warn("helius.window_full", { wallet, limit: SIGNATURES_PER_WALLET });
    if (fresh.length === 0) continue;
    const txs = await connection.getParsedTransactions(fresh, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    for (const tx of txs) {
      if (tx) out.push(...detectBuys(tx as unknown as ParsedTxLike, wallet));
    }
  }
  return out;
}

export function createHeliusSource(): CalloutSource {
  return {
    name: "helius",
    async fetch(input) {
      const env = getEnv();
      if (!env.heliusRpcUrl) throw new Error("helius: HELIUS_RPC_URL not configured");
      return fetchBuys(new Connection(env.heliusRpcUrl, "confirmed"), input);
    },
  };
}
