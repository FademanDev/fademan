/**
 * Helius RPC reader. Implemented for Phase 4+; NOT called while SOLANA_PROVIDER=mock (Phase 1-3).
 * Balance: sum of all token accounts for (owner, mint). Decimals: from the mint account (never hardcoded).
 */
import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getMint } from "@solana/spl-token";
import type { SolanaReader } from "@/lib/solana/types";

export function createHeliusReader(rpcUrl: string, connection: Connection = new Connection(rpcUrl, "confirmed")): SolanaReader {
  const decimalsCache = new Map<string, number>();
  return {
    name: "helius",
    async getTokenBalance(owner, mint) {
      const res = await connection.getParsedTokenAccountsByOwner(new PublicKey(owner), {
        mint: new PublicKey(mint),
        programId: TOKEN_PROGRAM_ID,
      });
      let total = 0;
      for (const { account } of res.value) {
        const info = (account.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number | null } } } }).parsed?.info;
        total += info?.tokenAmount?.uiAmount ?? 0;
      }
      return total;
    },
    async getMintDecimals(mint) {
      const hit = decimalsCache.get(mint);
      if (hit !== undefined) return hit;
      const info = await getMint(connection, new PublicKey(mint));
      decimalsCache.set(mint, info.decimals);
      return info.decimals;
    },
  };
}
