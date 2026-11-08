"use client";
import { useEffect } from "react";
import { WalletProviders } from "@/components/wallet/WalletProviders";
import { SessionProvider } from "@/components/wallet/SessionProvider";
import { StatsProvider } from "@/hooks/useStats";

export default function Providers({ children }: { children: React.ReactNode }) {
  // Tells the motion boot script (src/lib/motion-boot.ts) that React is alive, cancelling its 4 s fail-safe.
  useEffect(() => {
    document.documentElement.setAttribute("data-motion-ready", "");
  }, []);
  return (
    <WalletProviders>
      <SessionProvider>
        <StatsProvider>{children}</StatsProvider>
      </SessionProvider>
    </WalletProviders>
  );
}
