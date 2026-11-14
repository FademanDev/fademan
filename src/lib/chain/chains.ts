/**
 * Robinhood Chain definitions (ADR-12). Chain metadata (ids, public RPC, explorer) comes from viem's
 * table, not from env: it is public, constant data, the same category as a currency code.
 * The TARGET chain is chosen by CHAIN_ID / NEXT_PUBLIC_CHAIN_ID (no default). Pure, client-safe.
 */
import type { Chain } from "viem";
import { robinhood, robinhoodTestnet } from "viem/chains";

export const MAINNET_CHAIN_ID = robinhood.id; // 4663
export const TESTNET_CHAIN_ID = robinhoodTestnet.id; // 46630

export const SUPPORTED_CHAINS: Readonly<Record<number, Chain>> = {
  [robinhood.id]: robinhood,
  [robinhoodTestnet.id]: robinhoodTestnet,
};
export const SUPPORTED_CHAIN_IDS: readonly number[] = [robinhood.id, robinhoodTestnet.id];

export function isSupportedChainId(id: number | null | undefined): id is number {
  return typeof id === "number" && SUPPORTED_CHAIN_IDS.includes(id);
}

/** Throws for an unknown id so a misconfiguration never silently picks a network. */
export function chainFor(id: number): Chain {
  const chain = SUPPORTED_CHAINS[id];
  if (!chain) throw new Error(`unsupported chain id ${id} (expected ${MAINNET_CHAIN_ID} or ${TESTNET_CHAIN_ID})`);
  return chain;
}
