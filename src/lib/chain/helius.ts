/**
 * Helius (Solana JSON-RPC) reader. Balance = sum of every token account of (owner, mint), classic SPL Token and
 * Token-2022 alike (the mint filter covers both programs). Decimals from the parsed mint account. Server only.
 */
import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import type { ChainReader } from "@/lib/chain/types";

interface ParsedTokenInfo {
  tokenAmount?: { amount?: unknown };
}

export function createHeliusReader(rpcUrl: string, connection: Connection = new Connection(rpcUrl, "confirmed")): ChainReader {
  const decimalsCache = new Map<string, number>();
  return {
    name: "helius",
    async getTokenBalanceRaw(owner, mint) {
      const res = await connection.getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(mint) });
      let total = 0n;
      for (const { account } of res.value) {
        const info = (account.data as { parsed?: { info?: ParsedTokenInfo } }).parsed?.info;
        const amount = info?.tokenAmount?.amount;
        if (typeof amount === "string" && /^\d+$/.test(amount)) total += BigInt(amount);
      }
      return total;
    },
    async getMintDecimals(mint) {
      const hit = decimalsCache.get(mint);
      if (hit !== undefined) return hit;
      const res = await connection.getParsedAccountInfo(new PublicKey(mint));
      const decimals = (res.value?.data as { parsed?: { info?: { decimals?: unknown } } } | undefined)?.parsed?.info?.decimals;
      if (typeof decimals !== "number" || !Number.isInteger(decimals)) throw new Error("mint account has no decimals (not an SPL mint?)");
      decimalsCache.set(mint, decimals);
      return decimals;
    },
  };
}
