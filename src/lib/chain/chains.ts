/**
 * Elysium chain definitions (Kinetiq's Arbitrum Orbit L2 settling to HyperEVM, gas = HYPE; owner decision 2026-12-03,
 * ADR-25). Chain metadata (ids, public RPC, explorer) is public, constant data, the same category as a currency code,
 * so it lives here and not in env. ADR-12 took it from viem's table; viem 2.57.16 has no entry for 99901/99801 (its
 * `elysiumTestnet` is an UNRELATED chain, id 1338), hence `defineChain` (ADR-25).
 *
 * Sources, checked 2026-12-03: `eth_chainId` on both public RPCs (99901 / 99801); Kinetiq docs
 * (elysium.kinetiq.xyz/docs/connecting-to-elysium, /docs/contract-addresses); Multicall3 code read on 99901.
 * The TARGET chain is chosen by CHAIN_ID / NEXT_PUBLIC_CHAIN_ID (no default). Pure, client-safe.
 */
import { defineChain, type Chain } from "viem";

const HYPE = { name: "HYPE", symbol: "HYPE", decimals: 18 } as const;

export const elysium = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: HYPE,
  blockTime: 100,
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: {
    default: { name: "Elysium explorer", url: "https://elysium.kinetiq.xyz/explorer", apiUrl: "https://elysium.kinetiq.xyz/api" },
  },
  contracts: { multicall3: { address: "0xca11bde05977b3631167028862be2a173976ca11" } },
});

export const elysiumTestnet = defineChain({
  id: 99801,
  name: "Elysium Testnet",
  nativeCurrency: HYPE,
  blockTime: 100,
  rpcUrls: { default: { http: ["https://testnet-rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://explorer-elysium-testnet.t.conduit.xyz" } },
  testnet: true,
});

export const MAINNET_CHAIN_ID = elysium.id; // 99901
export const TESTNET_CHAIN_ID = elysiumTestnet.id; // 99801

export const SUPPORTED_CHAINS: Readonly<Record<number, Chain>> = {
  [elysium.id]: elysium,
  [elysiumTestnet.id]: elysiumTestnet,
};
export const SUPPORTED_CHAIN_IDS: readonly number[] = [elysium.id, elysiumTestnet.id];

/**
 * Explorer page paths per chain. The Kinetiq explorer serves its home at `/explorer`, addresses at `/address/<a>` and
 * transactions at `/transaction/<hash>` (not `/tx/`), so a plain `${url}/tx/…` would 404. [ASUMSI] path shape from
 * public links (2026-12-03); the pages sit behind a bot check, confirm in a browser. Testnet = Conduit's Blockscout.
 */
export const EXPLORER_PATHS: Readonly<Record<number, { origin: string; address: string; tx: string }>> = {
  [elysium.id]: { origin: "https://elysium.kinetiq.xyz", address: "address", tx: "transaction" },
  [elysiumTestnet.id]: { origin: "https://explorer-elysium-testnet.t.conduit.xyz", address: "address", tx: "tx" },
};

export function isSupportedChainId(id: number | null | undefined): id is number {
  return typeof id === "number" && SUPPORTED_CHAIN_IDS.includes(id);
}

/** Throws for an unknown id so a misconfiguration never silently picks a network. */
export function chainFor(id: number): Chain {
  const chain = SUPPORTED_CHAINS[id];
  if (!chain) throw new Error(`unsupported chain id ${id} (expected ${MAINNET_CHAIN_ID} or ${TESTNET_CHAIN_ID})`);
  return chain;
}
