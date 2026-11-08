"use client";
/**
 * Fade your own callouts (template lines 380-430, F6 replacement 2026-11-09, Plan A). Copy exactly as the template with
 * "pump.fun" → "Axiom" and "Solana" → "Robinhood Chain" (owner decision K5). The wallet signs a `link_axiom` message;
 * from then on its Axiom callouts are imported by the cron as UP calls and settle at T+24h like desk calls.
 */
import { useCallback, useEffect, useState } from "react";
import { useSignMessage } from "wagmi";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { useSession } from "@/components/wallet/SessionProvider";
import { ResultPill } from "@/components/ui/Pill";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { useStats } from "@/hooks/useStats";
import { revealIndex } from "@/lib/motion";
import { ApiClientError, apiFetch, postJson } from "@/lib/client/api";
import { MSG } from "@/lib/messages";
import { getPublicEnv } from "@/lib/public-env";
import { LINK_AXIOM_LINES, SIGN_IN_HEADER } from "@/lib/auth/message";
import { toChecksum } from "@/lib/auth/address";
import { agoShort, formatMcShort, settlesIn, shortAddress } from "@/lib/format";
import { MIN_LIQUIDITY_USD } from "@/lib/rules";
import type { PublicCall } from "@/types/db";

type Status = { kind: "" | "ok" | "err"; text: string };

const usdK = (v: number) => `$${Math.round(v / 1000)}K`;

export function Callouts() {
  const s = useSession();
  const { stats } = useStats();
  const { signMessageAsync } = useSignMessage();
  const env = getPublicEnv();
  const preLaunch = !env.fadeToken;

  const [linkedAt, setLinkedAt] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "", text: MSG.co_not_linked });
  const [nonce, setNonce] = useState<{ nonce: string; issuedAt: string } | null>(null);
  const [rows, setRows] = useState<PublicCall[] | null>(null);

  const authed = s.status === "authed" && s.address !== null;

  const loadRows = useCallback(async (address: string) => {
    try {
      const r = await apiFetch<{ calls: PublicCall[] }>(`/api/calls?address=${address}&source=axiom&limit=50`);
      setRows(r.calls);
    } catch {
      setRows([]);
    }
  }, []);

  // Link status + imported callouts of the signed-in wallet.
  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (!authed || !s.address) {
        if (alive) {
          setLinkedAt(null);
          setRows(null);
          setLoaded(true);
          setStatus({ kind: "", text: MSG.co_not_linked });
        }
        return;
      }
      try {
        const r = await apiFetch<{ linkedAt: string | null }>("/api/callouts/link");
        if (!alive) return;
        setLinkedAt(r.linkedAt);
        setStatus(r.linkedAt ? { kind: "ok", text: MSG.co_linked(shortAddress(s.address)) } : { kind: "", text: MSG.co_not_linked });
        if (r.linkedAt) await loadRows(s.address);
      } catch {
        if (alive) setStatus({ kind: "", text: MSG.co_not_linked });
      } finally {
        if (alive) setLoaded(true);
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [authed, s.address, loadRows]);

  const link = async () => {
    if (!authed || !s.address || busy || preLaunch) return;
    if (s.walletAddress !== s.address) {
      setStatus({ kind: "err", text: MSG.co_wrong_wallet });
      return;
    }
    setBusy(true);
    try {
      const n = await postJson<{ nonce: string; issuedAt: string; message: string }>("/api/auth/nonce", { address: s.address, purpose: "link_axiom" });
      setNonce({ nonce: n.nonce, issuedAt: n.issuedAt });
      setStatus({ kind: "", text: MSG.co_waiting_signature });
      let signature: string;
      try {
        signature = await signMessageAsync({ message: n.message });
      } catch {
        setStatus({ kind: "err", text: MSG.auth_declined });
        return;
      }
      const r = await postJson<{ linkedAt: string }>("/api/callouts/link", { address: s.address, nonce: n.nonce, signature, message: n.message });
      setLinkedAt(r.linkedAt);
      setStatus({ kind: "ok", text: MSG.co_linked(shortAddress(s.address)) });
      await loadRows(s.address);
    } catch (err) {
      setStatus({ kind: "err", text: err instanceof ApiClientError ? err.message : MSG.generic });
      if (err instanceof ApiClientError && err.status === 401) void s.refresh();
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    if (!authed || busy) return;
    setBusy(true);
    try {
      await apiFetch("/api/callouts/link", { method: "DELETE" });
      setLinkedAt(null);
      setNonce(null);
      setStatus({ kind: "", text: MSG.co_unlinked });
    } catch (err) {
      setStatus({ kind: "err", text: err instanceof ApiClientError ? err.message : MSG.generic });
    } finally {
      setBusy(false);
    }
  };

  // Steps: 1 connect, 2 sign to link, 3 import running.
  const step = !s.walletAddress ? 1 : !linkedAt ? 2 : 4;
  const stepCls = (k: number) => (k < step ? "done" : k === step ? "active" : "");

  const walletText = s.walletAddress ? toChecksum(s.walletAddress) : "— connect a wallet first —";
  const right = rows?.filter((c) => c.result === "right").length ?? 0;
  const wrong = rows?.filter((c) => c.result === "wrong").length ?? 0;

  return (
    <section id="callouts">
      <Reveal className="sec-head" blur>
        <div className="head-art">
          <Mascot pose="crystal" alt={ALT.headCallouts} size="head" live={false} />
          <h2>Fade your own callouts</h2>
        </div>
        <p>Link the wallet behind your Axiom profile. Every callout you post after that becomes an UP call on Fademan, settled 24 hours later on market cap.</p>
      </Reveal>

      <RevealGroup as="ol" className="link-steps">
        <li className={stepCls(1)} data-reveal-item style={revealIndex(0)}>
          <span className="ls-n">1</span>
          <div><b>Connect wallet</b><span>The same wallet as your Axiom profile.</span></div>
        </li>
        <li className={stepCls(2)} data-reveal-item style={revealIndex(1)}>
          <span className="ls-n">2</span>
          <div><b>Sign to link</b><span>A free message signature. No transaction, no approval.</span></div>
        </li>
        <li className={stepCls(3)} data-reveal-item style={revealIndex(2)}>
          <span className="ls-n">3</span>
          <div><b>Callouts import</b><span>New callouts arrive as UP calls and settle at T+24h.</span></div>
        </li>
      </RevealGroup>

      <div className="co-grid">
        <div className="panel">
          <div className="panel-h"><span>Link Axiom profile</span></div>
          <div className="co-link">
            <pre className="sign-msg">
              {SIGN_IN_HEADER}
              {"\n"}<span>{walletText}</span>{"\n\n"}
              {LINK_AXIOM_LINES.join("\n")}
              {"\n\n"}URI: {env.appUrl}
              {"\n"}Chain ID: {env.chainId ?? "--"}
              {"\n"}Nonce: <span>{nonce?.nonce ?? "--------"}</span>
              {"\n"}Issued at: <span>{nonce?.issuedAt ?? "--"}</span>
            </pre>
            <div className="cta">
              {!authed && !preLaunch && <ConnectButton className="btn solid" />}
              {authed && !linkedAt && (
                <button className="btn solid" type="button" onClick={() => void link()} disabled={busy || preLaunch || !loaded}>
                  {busy ? "Waiting…" : "Sign to link"}
                </button>
              )}
              {authed && linkedAt && (
                <button className="btn" type="button" onClick={() => void unlink()} disabled={busy}>
                  Unlink
                </button>
              )}
            </div>
            <p className={`co-status ${status.kind}`} role="status">
              {preLaunch ? MSG.desk_closed : !authed && s.status === "connected" ? MSG.co_sign_in_first : status.text}
            </p>
            {stats?.calloutsDegraded && linkedAt && <p className="co-status err">{MSG.co_degraded}</p>}
          </div>
        </div>

        <div className="panel">
          <div className="panel-h">
            <span>Imported callouts</span>
            <span className="mono">{rows && rows.length > 0 ? `${wrong} wrong · ${right} right` : "—"}</span>
          </div>
          <div className="table-wrap">
            <table className="co-table">
              <thead>
                <tr><th>Token</th><th>Called</th><th>MC at call</th><th>MC at T+24h</th><th>Change</th><th>Result</th></tr>
              </thead>
              <tbody>
                {(!rows || rows.length === 0) && (
                  <tr><td colSpan={6} className="co-empty">{MSG.co_empty}</td></tr>
                )}
                {rows?.map((c) => (
                  <tr key={c.id}>
                    <td>${c.symbol}</td>
                    <td>{agoShort(new Date(c.sourceCreatedAt ?? c.createdAt))}</td>
                    <td>{formatMcShort(c.mcStart)}</td>
                    <td>{c.result === "excluded" ? "Below min. liquidity" : c.mcEnd !== null ? formatMcShort(c.mcEnd) : c.result === "open" ? settlesIn(new Date(c.expiresAt)) : "—"}</td>
                    <td>
                      {c.changePct !== null ? (
                        <span className={c.changePct >= 0 ? "up" : "down"}>{`${c.changePct >= 0 ? "+" : ""}${(c.changePct * 100).toFixed(1)}%`}</span>
                      ) : "—"}
                    </td>
                    <td><ResultPill result={c.result} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="co-rules">
        <div><b>From the link onward</b><span>Callouts posted before you signed are ignored, so nobody can import a hand-picked history.</span></div>
        <div><b>One per token per 24h</b><span>Repeat callouts on the same coin inside 24 hours count once.</span></div>
        <div><b>Minimum liquidity</b><span>{`Coins below ${usdK(MIN_LIQUIDITY_USD)} liquidity at call time are excluded. No farming with dead launches.`}</span></div>
        <div><b>±0.5% is a void</b><span>A callout that ends flat counts neither way.</span></div>
        <div><b>No tragedy coins</b><span>Tokens about a real person&apos;s death or a real disaster are excluded and never appear in the Fade Feed.</span></div>
      </div>
    </section>
  );
}
