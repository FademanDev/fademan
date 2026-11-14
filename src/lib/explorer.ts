/** Block explorer links from viem's chain table (never literal URLs in components). Pure, client-safe. */
import { SUPPORTED_CHAINS } from "@/lib/chain/chains";
import { toChecksum } from "@/lib/auth/address";

export function explorerBaseUrl(chainId: number | null | undefined): string | null {
  if (typeof chainId !== "number") return null;
  return SUPPORTED_CHAINS[chainId]?.blockExplorers?.default.url ?? null;
}

export function txUrl(chainId: number | null | undefined, hash: string): string | null {
  const base = explorerBaseUrl(chainId);
  return base ? `${base}/tx/${hash}` : null;
}

export function addressUrl(chainId: number | null | undefined, address: string): string | null {
  const base = explorerBaseUrl(chainId);
  if (!base) return null;
  try {
    return `${base}/address/${toChecksum(address)}`;
  } catch {
    return null;
  }
}
