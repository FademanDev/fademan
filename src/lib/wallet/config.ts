/**
 * wagmi configuration (ADR-14). Both Elysium chains are always registered (constant public metadata from chain/chains.ts, ADR-25);
 * the TARGET chain comes from NEXT_PUBLIC_CHAIN_ID and is never defaulted. Client-safe, no process.env here.
 * `http()` without a URL uses the chain's public RPC from that table in the BROWSER only (switch/add network,
 * balance display by the wallet); the server never opens an RPC while CHAIN_PROVIDER=mock.
 */
import { createConfig, http, type CreateConnectorFn } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { BRAND_NAME, SITE_DESCRIPTION } from "@/lib/brand";
import { elysium, elysiumTestnet, isSupportedChainId } from "@/lib/chain/chains";
import { getPublicEnv } from "@/lib/public-env";

/** Target chain id from NEXT_PUBLIC_CHAIN_ID when it is a supported Elysium chain; null otherwise. */
export function targetChainId(): number | null {
  const id = getPublicEnv().chainId;
  return isSupportedChainId(id) ? id : null;
}

export function buildWagmiConfig(opts: { walletConnectProjectId: string; appUrl: string }) {
  // Widened on purpose: each connector carries its own storage-item type (walletConnect adds `*.requestedChains`), so an
  // array inferred from `injected` alone rejects it once @walletconnect/ethereum-provider is installed (2026-12-03).
  const connectors: CreateConnectorFn[] = [injected({ shimDisconnect: true })];
  if (opts.walletConnectProjectId) {
    connectors.push(
      walletConnect({
        projectId: opts.walletConnectProjectId,
        showQrModal: true,
        metadata: { name: BRAND_NAME, description: SITE_DESCRIPTION, url: opts.appUrl, icons: opts.appUrl ? [`${opts.appUrl}/assets/brand/fademan-logo.png`] : [] },
      }),
    );
  }
  return createConfig({
    chains: [elysiumTestnet, elysium],
    connectors,
    multiInjectedProviderDiscovery: true,
    ssr: true,
    transports: { [elysiumTestnet.id]: http(), [elysium.id]: http() },
  });
}

export type WagmiConfig = ReturnType<typeof buildWagmiConfig>;
