"use client";
/**
 * App session on top of wagmi (USER_FLOWS §2): nonce → EIP-191 signMessage → verify → httpOnly cookie.
 * Handles wrong network (switchChain / wallet_addEthereumChain), sign-in refusal, expired nonce (one automatic
 * retry), account change (logout, ask to sign again), and the second signature that links the wallet's buys
 * (`link_onchain`, USER_FLOWS §7). Addresses are lowercase everywhere in app state; compare with `sameAddress`.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAccount, useDisconnect, useSignMessage, useSwitchChain } from "wagmi";
import { ApiClientError, apiFetch, postJson } from "@/lib/client/api";
import { MSG } from "@/lib/messages";
import { normalizeAddress, sameAddress, type LowerAddress } from "@/lib/auth/address";
import { isWrongNetwork } from "@/lib/wallet/connectors";
import { targetChainId } from "@/lib/wallet/config";

export type SessionStatus = "loading" | "anon" | "connected" | "authed";

export interface LinkPrep {
  nonce: string;
  issuedAt: string;
  message: string;
}

export interface Session {
  status: SessionStatus;
  /** Wallet connected in wagmi (may differ from the signed-in address until re-signed). Lowercase. */
  walletAddress: LowerAddress | null;
  /** Signed-in address (cookie session). Lowercase. */
  address: LowerAddress | null;
  /** Chain the wallet is on, if connected. */
  chainId: number | undefined;
  /** Chain the app targets (NEXT_PUBLIC_CHAIN_ID); null when unset/unsupported. */
  targetChainId: number | null;
  wrongNetwork: boolean;
  busy: boolean;
  error: string | null;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  switchNetwork: () => Promise<boolean>;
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
  const { address: rawAddress, chainId, status: walletStatus } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { switchChainAsync } = useSwitchChain();
  const { disconnectAsync } = useDisconnect();
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastWallet = useRef<string | null>(null);

  const target = targetChainId();
  const walletAddress = rawAddress ? normalizeAddress(rawAddress) : null;
  const wrongNetwork = walletAddress !== null && isWrongNetwork(chainId, target);

  const refresh = useCallback(
    () =>
      apiFetch<SessionInfo>("/api/auth/session")
        .then((i) => setInfo({ address: i.address ? normalizeAddress(i.address) : null }))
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
    try {
      await disconnectAsync();
    } catch {
      /* ignore */
    }
  }, [disconnectAsync]);

  // accountChanged: a different wallet than the signed-in one invalidates the session (USER_FLOWS §2.6)
  useEffect(() => {
    if (lastWallet.current && walletAddress && walletAddress !== lastWallet.current && info?.address && !sameAddress(info.address, walletAddress)) {
      void postJson("/api/auth/logout", {}).catch(() => undefined).then(() => setInfo({ address: null }));
    }
    lastWallet.current = walletAddress;
  }, [walletAddress, info?.address]);

  const switchNetwork = useCallback(async (): Promise<boolean> => {
    if (target === null) return false;
    try {
      await switchChainAsync({ chainId: target }); // wagmi falls back to wallet_addEthereumChain when the chain is unknown (4902)
      return true;
    } catch {
      setError(MSG.wrong_network);
      return false;
    }
  }, [switchChainAsync, target]);

  const sign = useCallback(
    async (message: string): Promise<`0x${string}`> => {
      try {
        return await signMessageAsync({ message });
      } catch {
        throw new ApiClientError(0, "declined", MSG.auth_declined);
      }
    },
    [signMessageAsync],
  );

  const signIn = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      if (!walletAddress) throw new ApiClientError(0, "no_wallet", MSG.auth_required);
      if (wrongNetwork && !(await switchNetwork())) return false;
      const attempt = async () => {
        const { nonce, message } = await postJson<{ nonce: string; issuedAt: string; message: string }>("/api/auth/nonce", { address: walletAddress });
        const signature = await sign(message);
        await postJson("/api/auth/verify", { address: walletAddress, nonce, signature, message });
      };
      try {
        await attempt();
      } catch (e) {
        // expired nonce (user waited > 10 min): one automatic retry (USER_FLOWS §2.4)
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
  }, [walletAddress, wrongNetwork, switchNetwork, sign, refresh]);

  const prepareLink = useCallback(async (): Promise<LinkPrep> => {
    if (!walletAddress) throw new ApiClientError(0, "no_wallet", MSG.auth_required);
    return postJson<LinkPrep>("/api/auth/nonce", { address: walletAddress, purpose: "link_onchain" });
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

  // "reconnecting" is wagmi's state on the server and the first client paint (ssr: true) → identical hydration
  const status: SessionStatus =
    info === null || walletStatus === "reconnecting" ? "loading" : info.address ? "authed" : walletAddress ? "connected" : "anon";

  const value = useMemo<Session>(
    () => ({
      status,
      walletAddress,
      address: info?.address ? (info.address as LowerAddress) : null,
      chainId,
      targetChainId: target,
      wrongNetwork,
      busy,
      error,
      signIn,
      signOut,
      switchNetwork,
      refresh,
      prepareLink,
      completeLink,
      clearError: () => setError(null),
    }),
    [status, walletAddress, info, chainId, target, wrongNetwork, busy, error, signIn, signOut, switchNetwork, refresh, prepareLink, completeLink],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}
