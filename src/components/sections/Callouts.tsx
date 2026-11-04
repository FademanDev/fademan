"use client";
/** Fade your own callouts (template lines 380-430, USER_FLOWS §7). */
import { useEffect, useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { useSession, type LinkPrep } from "@/components/wallet/SessionProvider";
import { ResultPill } from "@/components/ui/Pill";
import { useStats } from "@/hooks/useStats";
import { ApiClientError, apiFetch, postJson } from "@/lib/client/api";
import { MSG } from "@/lib/messages";
import { STATEMENTS } from "@/lib/auth/message";
import { agoShort, fmtChange, formatMcShort, settlesIn, shortAddress, utcDateTime } from "@/lib/format";
import { MIN_LIQUIDITY_USD, VOID_THRESHOLD } from "@/lib/rules";
import type { PublicCall } from "@/types/db";

type Status = { cls: "" | "ok" | "err"; text: string };

export function Callouts() {
  const s = useSession();
  const { stats } = useStats();
  // prep is only valid for the wallet it was issued to
  const [prepFor, setPrepFor] = useState<{ address: string; prep: LinkPrep } | null>(null);
  const [override, setOverride] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowsFor, setRowsFor] = useState<{ address: string; rows: PublicCall[] } | null>(null);
  const [url, setUrl] = useState("");
  const [manualMsg, setManualMsg] = useState<{ cls: "ok" | "err"; text: string } | null>(null);
  const [rowsVersion, setRowsVersion] = useState(0);

  const linked = Boolean(s.pumpfunLinkedAt);
  const step = s.status !== "authed" ? 1 : linked ? 4 : 2;
  const prep = s.status === "authed" && prepFor && prepFor.address === s.address ? prepFor.prep : null;
  const rows = s.address && rowsFor && rowsFor.address === s.address ? rowsFor.rows : null;

  // imported callouts of the signed-in wallet
  useEffect(() => {
    const address = s.address;
    if (!address) return;
    let alive = true;
    apiFetch<{ calls: PublicCall[] }>(`/api/calls?address=${address}&limit=100`)
      .then((r) => alive && setRowsFor({ address, rows: r.calls.filter((c) => c.source === "pumpfun") }))
      .catch(() => alive && setRowsFor({ address, rows: [] }));
    return () => {
      alive = false;
    };
  }, [s.address, s.pumpfunLinkedAt, rowsVersion]);

  // real sign message (nonce + issued-at) as soon as the wallet is signed in and not yet linked
  useEffect(() => {
    const address = s.address;
    if (s.status !== "authed" || !address || linked || (prepFor && prepFor.address === address)) return;
    let alive = true;
    s.prepareLink()
      .then((p) => alive && setPrepFor({ address, prep: p }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [s, linked, prepFor]);

  const status: Status =
    override ??
    (linked && s.pumpfunLinkedAt
      ? { cls: "ok", text: `Linked since ${utcDateTime(new Date(s.pumpfunLinkedAt))}` }
      : { cls: "", text: "Not linked." });

  const link = async () => {
    if (!prep || !s.address) return;
    setBusy(true);
    setOverride({ cls: "", text: "Waiting for signature…" });
    try {
      await s.completeLink(prep);
      setOverride({ cls: "ok", text: `Signature verified. Profile ${shortAddress(s.address)} linked.` });
    } catch (e) {
      const msg = e instanceof ApiClientError ? (e.status === 401 && e.code.startsWith("nonce_") ? MSG.link_expired : e.message) : MSG.generic;
      setOverride({ cls: "err", text: msg });
      if (e instanceof ApiClientError && e.status === 401) setPrepFor(null);
    } finally {
      setBusy(false);
    }
  };

  const importManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualMsg(null);
    try {
      await postJson("/api/callouts/manual", { url });
      setManualMsg({ cls: "ok", text: "Imported." });
      setUrl("");
      setRowsVersion((v) => v + 1);
    } catch (err) {
      setManualMsg({ cls: "err", text: err instanceof ApiClientError ? err.message : MSG.generic });
    }
  };

  const wrong = rows?.filter((r) => r.result === "wrong").length ?? 0;
  const right = rows?.filter((r) => r.result === "right").length ?? 0;
  const degraded = stats?.pumpfunDegraded ?? false;
  const walletLine = s.walletAddress ?? "— connect a wallet first —";
  const uri = prep ? (prep.message.split("\nURI: ")[1]?.split("\n")[0] ?? "") : "";

  return (
    <section id="callouts">
      <div className="sec-head">
        <div className="head-art">
          <Mascot pose="crystal" alt={ALT.headCallouts} size="head" live={false} />
          <h2>Fade your own callouts</h2>
        </div>
        <p>Link the wallet behind your pump.fun profile. Every callout you post after that becomes an UP call on Fademan, settled 24 hours later on market cap.</p>
      </div>

      <ol className="link-steps">
        {[
          ["Connect wallet", "The same wallet as your pump.fun profile."],
          ["Sign to link", "A free message signature. No transaction, no approval."],
          ["Callouts import", "New callouts arrive as UP calls and settle at T+24h."],
        ].map(([b, t], i) => (
          <li key={b} className={step === i + 1 ? "active" : step > i + 1 ? "done" : ""}>
            <span className="ls-n">{i + 1}</span>
            <div>
              <b>{b}</b>
              <span>{t}</span>
            </div>
          </li>
        ))}
      </ol>

      <div className="co-grid">
        <div className="panel">
          <div className="panel-h">
            <span>Link pump.fun profile</span>
            {degraded && <span className="tag">IMPORT PAUSED</span>}
          </div>
          <div className="co-link">
            <pre className="sign-msg">
              {"FADEMAN wants you to sign in with your Solana account:\n"}
              <span>{walletLine}</span>
              {"\n\n" + STATEMENTS.link_pumpfun + "\n\n"}
              {uri ? `URI: ${uri}\n` : ""}
              {"Nonce: "}
              <span>{prep?.nonce ?? "--------"}</span>
              {"\nIssued at: "}
              <span>{prep?.issuedAt ?? "--"}</span>
            </pre>
            <div className="cta">
              {s.status !== "authed" ? (
                <ConnectButton className="btn solid" />
              ) : !linked ? (
                <button className="btn solid" type="button" onClick={() => void link()} disabled={busy || !prep} aria-busy={busy}>
                  {busy ? "Waiting…" : "Link profile"}
                </button>
              ) : null}
            </div>
            <p className={`co-status ${status.cls}`} role="status">
              {status.text}
            </p>
          </div>
        </div>

        <div className="panel">
          <div className="panel-h">
            <span>Imported callouts</span>
            <span className="mono">{rows && rows.length ? `${wrong} wrong · ${right} right` : "—"}</span>
          </div>
          <div className="table-wrap">
            <table className="co-table">
              <thead>
                <tr><th>Token</th><th>Called</th><th>MC at call</th><th>MC at T+24h</th><th>Change</th><th>Result</th></tr>
              </thead>
              <tbody>
                {(!rows || rows.length === 0) && (
                  <tr>
                    <td colSpan={6} className="co-empty">
                      {linked ? "Linked. New callouts show up here within 15 minutes." : "Link a profile to see your callouts here. Each one becomes an UP call."}
                    </td>
                  </tr>
                )}
                {rows?.map((c) => (
                  <tr key={c.id}>
                    <td>${c.symbol}</td>
                    <td>{agoShort(new Date(c.createdAt))}</td>
                    <td>{formatMcShort(c.mcStart)}</td>
                    <td>{c.result === "excluded" ? "Below min. liquidity" : c.mcEnd !== null ? formatMcShort(c.mcEnd) : c.result === "open" ? settlesIn(new Date(c.expiresAt)) : "—"}</td>
                    <td className={c.changePct !== null ? (c.changePct >= 0 ? "up" : "down") : ""}>{c.changePct !== null ? fmtChange(c.changePct) : "—"}</td>
                    <td><ResultPill result={c.result} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {s.status === "authed" && (
            <div className="co-manual">
              {degraded && <p className="dim">{MSG.co_paused}</p>}
              <form onSubmit={importManual}>
                <label htmlFor="co-url" className="visually-hidden">Paste a callout link</label>
                <input type="text" id="co-url" placeholder="Paste a callout link" value={url} onChange={(e) => setUrl(e.target.value)} />
                <button className="btn" type="submit" disabled={!url}>Import</button>
              </form>
              {manualMsg && <p className={`co-status ${manualMsg.cls}`} role="status">{manualMsg.text}</p>}
            </div>
          )}
        </div>
      </div>

      <div className="co-rules">
        <div><b>From the link onward</b><span>Callouts posted before you signed are ignored, so nobody can import a hand-picked history.</span></div>
        <div><b>One per token per 24h</b><span>Repeat callouts on the same coin inside 24 hours count once.</span></div>
        <div><b>Minimum liquidity</b><span>Coins below ${Math.round(MIN_LIQUIDITY_USD / 1000)}K liquidity at call time are excluded. No farming with dead launches.</span></div>
        <div><b>±{(VOID_THRESHOLD * 100).toFixed(1)}% is a void</b><span>A callout that ends flat counts neither way.</span></div>
        <div><b>No tragedy coins</b><span>Tokens about a real person&apos;s death or a real disaster are excluded and never appear in the Fade Feed.</span></div>
      </div>
    </section>
  );
}
