/**
 * wagmi configuration (ADR-14). Both Robinhood chains are always registered (constant public metadata from viem);
 * the TARGET chain comes from NEXT_PUBLIC_CHAIN_ID and is never defaulted. Client-safe, no process.env here.
 * `http()` without a URL uses the chain's public RPC from viem's table in the BROWSER only (switch/add network,
 * balance display by the wallet); the server never opens an RPC while CHAIN_PROVIDER=mock.
 */
import { createConfig, http } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { robinhood, robinhoodTestnet } from "viem/chains";
import { BRAND_NAME, SITE_DESCRIPTION } from "@/lib/brand";
import { isSupportedChainId } from "@/lib/chain/chains";
import { getPublicEnv } from "@/lib/public-env";

/** Target chain id from NEXT_PUBLIC_CHAIN_ID when it is a supported Robinhood chain; null otherwise. */
export function targetChainId(): number | null {
  const id = getPublicEnv().chainId;
  return isSupportedChainId(id) ? id : null;
}

export function buildWagmiConfig(opts: { walletConnectProjectId: string; appUrl: string }) {
  const connectors = [injected({ shimDisconnect: true })];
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
    chains: [robinhoodTestnet, robinhood],
    connectors,
    multiInjectedProviderDiscovery: true,
    ssr: true,
    transports: { [robinhoodTestnet.id]: http(), [robinhood.id]: http() },
  });
}

export type WagmiConfig = ReturnType<typeof buildWagmiConfig>;
