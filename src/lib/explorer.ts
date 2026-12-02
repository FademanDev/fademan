/** Block explorer links from the chain table in chain/chains.ts (never literal URLs in components). Pure, client-safe. */
import { EXPLORER_PATHS, SUPPORTED_CHAINS } from "@/lib/chain/chains";
import { toChecksum } from "@/lib/auth/address";

/** Explorer home page (footer link). */
export function explorerBaseUrl(chainId: number | null | undefined): string | null {
  if (typeof chainId !== "number") return null;
  return SUPPORTED_CHAINS[chainId]?.blockExplorers?.default.url ?? null;
}

export function txUrl(chainId: number | null | undefined, hash: string): string | null {
  if (typeof chainId !== "number") return null;
  const p = EXPLORER_PATHS[chainId];
  return p ? `${p.origin}/${p.tx}/${hash}` : null;
}

export function addressUrl(chainId: number | null | undefined, address: string): string | null {
  if (typeof chainId !== "number") return null;
  const p = EXPLORER_PATHS[chainId];
  if (!p) return null;
  try {
    return `${p.origin}/${p.address}/${toChecksum(address)}`;
  } catch {
    return null;
  }
}
