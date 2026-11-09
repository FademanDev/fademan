"use client";
/** Nav button states (DESIGN_SYSTEM §3.5): Connect wallet → Sign in → 7xQp…k3Fa with a Sign out menu. */
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/components/wallet/SessionProvider";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { shortAddress } from "@/lib/format";

export function ConnectButton({ className = "btn" }: { className?: string }) {
  const { setVisible } = useWalletModal();
  const s = useSession();
  const [open, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (s.status === "authed" && s.address) {
    return (
      <div className="wallet-menu" ref={ref}>
        <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} onClick={() => setMenu((v) => !v)}>
          <span className="addr">{shortAddress(s.address)}</span>
        </button>
        {open && (
          <div className="menu" role="menu">
            <button type="button" role="menuitem" onClick={() => void s.signOut()}>
              Sign out
            </button>
          </div>
        )}
      </div>
    );
  }
  if (s.status === "connected") {
    return (
      <button type="button" className={className} onClick={() => void s.signIn()} disabled={s.busy} aria-busy={s.busy}>
        {s.busy ? "Signing…" : "Sign in"}
      </button>
    );
  }
  return (
    <button type="button" className={className} onClick={() => setVisible(true)} disabled={s.status === "loading"}>
      Connect wallet
    </button>
  );
}
