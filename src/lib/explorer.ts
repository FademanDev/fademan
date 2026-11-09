/**
 * Solscan links per cluster (the only place the explorer base lives; components never hold literal URLs). Pure, client-safe.
 */
import type { SolanaCluster } from "@/lib/env-types";

export const EXPLORER_BASE = "https://solscan.io";
export const EXPLORER_NAME = "Solscan";

function suffix(cluster: SolanaCluster): string {
  return cluster === "devnet" ? "?cluster=devnet" : "";
}

export function explorerBaseUrl(cluster: SolanaCluster | null | undefined): string | null {
  return cluster ? `${EXPLORER_BASE}${suffix(cluster)}` : null;
}

export function txUrl(cluster: SolanaCluster | null | undefined, signature: string): string | null {
  return cluster ? `${EXPLORER_BASE}/tx/${encodeURIComponent(signature)}${suffix(cluster)}` : null;
}

export function addressUrl(cluster: SolanaCluster | null | undefined, address: string): string | null {
  return cluster ? `${EXPLORER_BASE}/account/${encodeURIComponent(address.trim())}${suffix(cluster)}` : null;
}

export function tokenUrl(cluster: SolanaCluster | null | undefined, mint: string): string | null {
  return cluster ? `${EXPLORER_BASE}/token/${encodeURIComponent(mint.trim())}${suffix(cluster)}` : null;
}
