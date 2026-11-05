"use client";
/**
 * Custom wallet picker (DESIGN_SYSTEM §3.15): lists EIP-6963 injected wallets (MetaMask, Phantom EVM, …) and the
 * WalletConnect connector (Robinhood Wallet / mobile) when a project id is configured. Dialog semantics, Esc and
 * backdrop close, focus moves to the first wallet, reduced motion honoured. Rejections are silent; other errors
 * surface through `onError` (CustomAlert in WalletProviders).
 */
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useConnect, useConnectors, type Connector } from "wagmi";
import { UserRejectedRequestError } from "viem";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useWalletModal } from "@/components/wallet/WalletModalProvider";
import { connectorHint, listConnectorsForModal } from "@/lib/wallet/connectors";
import { targetChainId } from "@/lib/wallet/config";
import { WALLET_HELP_URL } from "@/lib/brand";
import { MSG } from "@/lib/messages";

export function WalletModal({ onError }: { onError: (message: string) => void }) {
  const { open, setOpen } = useWalletModal();
  const reduced = useReducedMotion();
  const connectors = useConnectors();
  const { connectAsync } = useConnect();
  const [busyId, setBusyId] = useState<string | null>(null);
  const firstRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const views = listConnectorsForModal(connectors.map((c) => ({ id: c.id, name: c.name, icon: c.icon, type: c.type })));
  const byId = new Map<string, Connector>(connectors.map((c) => [c.id, c]));
  const target = targetChainId();

  const pick = async (id: string) => {
    const connector = byId.get(id);
    if (!connector || busyId) return;
    setBusyId(id);
    try {
      await connectAsync(target === null ? { connector } : { connector, chainId: target });
      setOpen(false);
    } catch (err) {
      if (err instanceof UserRejectedRequestError || /reject|denied|cancel/i.test(err instanceof Error ? err.message : "")) return;
      if (/already connected/i.test(err instanceof Error ? err.message : "")) { setOpen(false); return; }
      onError(err instanceof Error ? (("shortMessage" in err && typeof err.shortMessage === "string") ? err.shortMessage : err.message) : MSG.generic);
    } finally {
      setBusyId(null);
    }
  };

  const anim = reduced ? {} : { initial: { opacity: 0, scale: 0.98 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.98 }, transition: { duration: 0.2, ease: "easeOut" as const } };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] grid place-items-center p-4">
          <motion.div className="fixed inset-0 bg-ink/70 backdrop-blur-[8px]" onClick={() => setOpen(false)} {...(reduced ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } })} />
          <motion.div role="dialog" aria-modal="true" aria-labelledby="wallet-title" className="panel wallet-modal" {...anim}>
            <button type="button" className="close" aria-label="Close" onClick={() => setOpen(false)}>×</button>
            <h3 id="wallet-title">Connect wallet</h3>
            <p className="sub">{target === null ? MSG.wallet_unconfigured : "Robinhood Chain. A message signature only, no transaction."}</p>
            {views.length === 0 ? (
              <>
                <p className="wallet-empty">{MSG.wallet_empty}</p>
                <a className="btn" href={WALLET_HELP_URL} target="_blank" rel="noopener noreferrer">How to set up a wallet</a>
              </>
            ) : (
              <ul className="wallet-list">
                {views.map((c, i) => {
                  const hint = connectorHint(c);
                  return (
                    <li key={c.id}>
                      <button ref={i === 0 ? firstRef : undefined} type="button" className="wallet-item" onClick={() => void pick(c.id)} disabled={busyId !== null || target === null} aria-busy={busyId === c.id}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- EIP-6963 icons are wallet-provided data URIs; next/image cannot optimise them */}
                        {c.icon ? <img src={c.icon} alt="" width={24} height={24} /> : <span className="wallet-ico" aria-hidden="true" />}
                        <span className="wallet-text">
                          <b>{busyId === c.id ? "Connecting…" : c.name}</b>
                          {hint && <span>{hint}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
