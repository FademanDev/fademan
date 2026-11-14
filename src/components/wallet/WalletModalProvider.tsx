"use client";
/** Open/close state of the custom wallet modal (replaces the Solana adapter's useWalletModal). */
import { createContext, useContext, useMemo, useState } from "react";

interface WalletModalState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const Ctx = createContext<WalletModalState | null>(null);

export function WalletModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open, setOpen }), [open]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWalletModal(): WalletModalState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWalletModal must be used inside WalletModalProvider");
  return v;
}
