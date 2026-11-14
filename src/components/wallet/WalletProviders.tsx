"use client";
/**
 * wagmi + react-query providers for Robinhood Chain (ADR-14). Connectors: EIP-6963 injected wallets (MetaMask,
 * Phantom EVM, Rabby, …) and WalletConnect (Robinhood Wallet mobile) when NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set.
 * `ssr: true` in the config makes the first client render identical to the server render (status "reconnecting"),
 * so no next/dynamic is needed. Connector errors surface in the restyled CustomAlert.
 *
 * The config is built in a state initialiser that never throws: these providers wrap the whole page (Loader included),
 * so an exception here would fail hydration for everything.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { WagmiProvider } from "wagmi";
import CustomAlert from "@/components/CustomAlert";
import { WalletModal } from "@/components/wallet/WalletModal";
import { WalletModalProvider } from "@/components/wallet/WalletModalProvider";
import { getPublicEnv } from "@/lib/public-env";
import { buildWagmiConfig } from "@/lib/wallet/config";

export function WalletProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [config] = useState(() => {
    const { walletConnectProjectId, appUrl } = getPublicEnv();
    try {
      return buildWagmiConfig({ walletConnectProjectId, appUrl });
    } catch {
      // a broken optional connector must not take the page down: browser wallets only
      return buildWagmiConfig({ walletConnectProjectId: "", appUrl });
    }
  });
  const [alert, setAlert] = useState<string | null>(null);

  return (
    <WagmiProvider config={config} reconnectOnMount>
      <QueryClientProvider client={queryClient}>
        <WalletModalProvider>
          {children}
          <WalletModal onError={setAlert} />
          <CustomAlert isOpen={alert !== null} title="Wallet" message={alert ?? ""} onClose={() => setAlert(null)} />
        </WalletModalProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
