"use client";
import { WalletProviders } from "@/components/wallet/WalletProviders";
import { SessionProvider } from "@/components/wallet/SessionProvider";
import { StatsProvider } from "@/hooks/useStats";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WalletProviders>
      <SessionProvider>
        <StatsProvider>{children}</StatsProvider>
      </SessionProvider>
    </WalletProviders>
  );
}
