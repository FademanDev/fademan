"use client";
/**
 * Solana wallet adapter (brief "Wallet"): Phantom and Solflare explicitly, Backpack and any other Wallet Standard wallet
 * auto-detected. Sign-in is a message signature only, so no ConnectionProvider/RPC endpoint is needed in the browser
 * (no endpoint literal, no fallback). The @solana/wallet-adapter-react-ui modal is restyled in src/app/wallet.css.
 * Adapter errors (wallet not installed, connection refused) surface in the restyled CustomAlert.
 */
import { WalletProvider } from "@solana/wallet-adapter-react";
import { WalletNotReadyError, type Adapter, type WalletError } from "@solana/wallet-adapter-base";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { useCallback, useMemo, useState } from "react";
import CustomAlert from "@/components/CustomAlert";
import "@solana/wallet-adapter-react-ui/styles.css";

export function WalletProviders({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  const [alert, setAlert] = useState<{ message: string; link?: { href: string; label: string } } | null>(null);

  const onError = useCallback((error: WalletError, adapter?: Adapter) => {
    // the user closing the wallet prompt is not an error worth a dialog
    if (error.name === "WalletConnectionError" && /reject|cancel|closed/i.test(error.message)) return;
    if (error instanceof WalletNotReadyError) {
      const url = adapter?.url;
      setAlert({ message: `${adapter?.name ?? "That wallet"} isn't installed in this browser.`, link: url ? { href: url, label: `Get ${adapter?.name ?? "the wallet"}` } : undefined });
      return;
    }
    setAlert({ message: error.message || "The wallet didn't respond." });
  }, []);

  return (
    <WalletProvider wallets={wallets} autoConnect onError={onError}>
      <WalletModalProvider>
        {children}
        <CustomAlert isOpen={alert !== null} title="Wallet" message={alert?.message ?? ""} link={alert?.link} onClose={() => setAlert(null)} />
      </WalletModalProvider>
    </WalletProvider>
  );
}
