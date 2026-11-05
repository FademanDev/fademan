/** JSON-RPC chain reader (viem) for Robinhood Chain. Phase 4B+: only built when CHAIN_PROVIDER=rpc. */
import "server-only";
import { createPublicClient, erc20Abi, http, type Address, type PublicClient } from "viem";
import { chainFor } from "@/lib/chain/chains";
import type { ChainReader } from "@/lib/chain/types";

export function createRpcReader(rpcUrl: string, chainId: number, client?: PublicClient): ChainReader {
  const publicClient = client ?? createPublicClient({ chain: chainFor(chainId), transport: http(rpcUrl) });
  const decimalsCache = new Map<string, number>();
  return {
    name: "rpc",
    async getTokenBalanceRaw(owner: Address, token: Address) {
      return publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] });
    },
    async getTokenDecimals(token: Address) {
      const key = token.toLowerCase();
      const hit = decimalsCache.get(key);
      if (hit !== undefined) return hit;
      const d = await publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" });
      decimalsCache.set(key, d);
      return d;
    },
  };
}
