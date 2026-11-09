"use client";
/**
 * App session on top of the Solana wallet adapter (USER_FLOWS §2): nonce → signMessage (ed25519) → verify → httpOnly
 * cookie. Handles refusal, an expired nonce (one automatic retry), an account change (logout, ask to sign again), and
 * the second signature that links the wallet's callouts and buys (`link_pumpfun`, §7).
 */
import { useWallet } from "@solana/wallet-adapter-react";
import bs58 from "bs58";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ApiClientError, apiFetch, postJson } from "@/lib/client/api";
import { MSG } from "@/lib/messages";

export type SessionStatus = "loading" | "anon" | "connected" | "authed";

export interface LinkPrep {
  nonce: string;
  issuedAt: string;
  message: string;
}

export interface Session {
  status: SessionStatus;
  /** Wallet connected in the adapter (base58; may differ from the signed-in address until re-signed). */
  walletAddress: string | null;
  /** Signed-in address (cookie session). */
  address: string | null;
  busy: boolean;
  error: string | null;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Nonce + exact message for the link signature (shown in the Callouts panel before signing). */
  prepareLink: () => Promise<LinkPrep>;
  /** Sign the prepared message and link; resolves with the link time. */
  completeLink: (prep: LinkPrep) => Promise<string>;
  clearError: () => void;
}

const Ctx = createContext<Session | null>(null);

interface SessionInfo {
  address: string | null;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const wallet = useWallet();
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastWallet = useRef<string | null>(null);

  const walletAddress = wallet.publicKey?.toBase58() ?? null;

  const refresh = useCallback(
    () =>
      apiFetch<SessionInfo>("/api/auth/session")
        .then((i) => setInfo({ address: i.address ?? null }))
        .catch(() => setInfo({ address: null })),
    [],
  );

  useEffect(() => {
    const id = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(id);
  }, [refresh]);

  const signOut = useCallback(async () => {
    try {
      await postJson("/api/auth/logout", {});
    } catch {
      /* cookie clear is best effort */
    }
    setInfo({ address: null });
    if (wallet.connected) {
      try {
        await wallet.disconnect();
      } catch {
        /* ignore */
      }
    }
  }, [wallet]);

  // accountChanged: a different wallet than the signed-in one invalidates the session (USER_FLOWS §2)
  useEffect(() => {
    if (lastWallet.current && walletAddress && walletAddress !== lastWallet.current && info?.address && info.address !== walletAddress) {
      void postJson("/api/auth/logout", {}).catch(() => undefined).then(() => setInfo({ address: null }));
    }
    lastWallet.current = walletAddress;
  }, [walletAddress, info?.address]);

  const sign = useCallback(
    async (message: string): Promise<string> => {
      if (!wallet.signMessage) throw new ApiClientError(0, "no_wallet", MSG.wallet_cannot_sign);
      try {
        return bs58.encode(await wallet.signMessage(new TextEncoder().encode(message)));
      } catch {
        throw new ApiClientError(0, "declined", MSG.auth_declined);
      }
    },
    [wallet],
  );

  const signIn = useCallback(async (): Promise<boolean> => {
    if (!walletAddress) return false;
    setBusy(true);
    setError(null);
    try {
      const attempt = async () => {
        const { nonce, message } = await postJson<{ nonce: string; issuedAt: string; message: string }>("/api/auth/nonce", { address: walletAddress });
        const signature = await sign(message);
        await postJson("/api/auth/verify", { address: walletAddress, nonce, signature, message });
      };
      try {
        await attempt();
      } catch (e) {
        // expired nonce (user waited > 10 min): one automatic retry (USER_FLOWS §2)
        if (e instanceof ApiClientError && e.status === 401 && e.code.startsWith("nonce_")) await attempt();
        else throw e;
      }
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : MSG.generic);
      return false;
    } finally {
      setBusy(false);
    }
  }, [walletAddress, sign, refresh]);

  const prepareLink = useCallback(async (): Promise<LinkPrep> => {
    if (!walletAddress) throw new ApiClientError(0, "no_wallet", MSG.auth_required);
    return postJson<LinkPrep>("/api/auth/nonce", { address: walletAddress, purpose: "link_pumpfun" });
  }, [walletAddress]);

  const completeLink = useCallback(
    async (prep: LinkPrep): Promise<string> => {
      if (!walletAddress) throw new ApiClientError(0, "no_wallet", MSG.auth_required);
      const signature = await sign(prep.message);
      const res = await postJson<{ linkedAt: string }>("/api/callouts/link", { address: walletAddress, nonce: prep.nonce, signature, message: prep.message });
      return res.linkedAt;
    },
    [walletAddress, sign],
  );

  const status: SessionStatus = info === null ? "loading" : info.address ? "authed" : walletAddress ? "connected" : "anon";

  const value = useMemo<Session>(
    () => ({
      status,
      walletAddress,
      address: info?.address ?? null,
      busy,
      error,
      signIn,
      signOut,
      refresh,
      prepareLink,
      completeLink,
      clearError: () => setError(null),
    }),
    [status, walletAddress, info, busy, error, signIn, signOut, refresh, prepareLink, completeLink],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}
