"use client";
/** Call Desk (USER_FLOWS §3; v2 UI 2026-11-10, fademan-v2.html lines 2777-2868 + 4122-4158). The client sends only
 *  mint, direction, confidence, thesis. The ticket is still `buildTicket()` (arrows coloured on render); the "Locked"
 *  stamp and the confetti fire only after the server accepted the call. */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { useSession } from "@/components/wallet/SessionProvider";
import { ResultPill } from "@/components/ui/Pill";
import { popConfetti } from "@/lib/client/confetti";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
import { ApiClientError, apiFetch, postJson } from "@/lib/client/api";
import { MSG } from "@/lib/messages";
import { getPublicEnv } from "@/lib/public-env";
import { CONFIDENCE_DEFAULT, CONFIDENCE_MAX, CONFIDENCE_MIN, MAX_CALLS_PER_DAY, THESIS_MAX_LEN } from "@/lib/rules";
import { buildTicket } from "@/lib/ticket";
import { formatMcShort, settlesIn } from "@/lib/format";
import type { MascotState } from "@/lib/score";
import type { PublicCall } from "@/types/db";
import type { Direction } from "@/types/domain";

interface Token {
  mint: string;
  symbol: string;
}
type Toast = { kind: "ok" | "err" | "warn"; text: string } | null;

export function CallDesk() {
  const s = useSession();
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [mint, setMint] = useState("");
  const [direction, setDirection] = useState<Direction>("up");
  const [confidence, setConfidence] = useState(CONFIDENCE_DEFAULT);
  const [thesis, setThesis] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [saved, setSaved] = useState<PublicCall | null>(null);
  const [callsLeft, setCallsLeft] = useState<number | null>(null);
  const [mascot, setMascot] = useState<MascotState>("idle");
  const [mine, setMine] = useState<PublicCall[] | null>(null);
  const [showMine, setShowMine] = useState(false);
  const [stampKey, setStampKey] = useState(0);
  const stampRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    apiFetch<{ tokens: Token[] }>("/api/tokens")
      .then((r) => {
        setTokens(r.tokens);
        if (r.tokens[0]) setMint((m) => m || r.tokens[0].mint);
      })
      .catch(() => setTokens([]));
  }, []);

  const symbol = tokens?.find((t) => t.mint === mint)?.symbol ?? "—";
  const ticket = useMemo(() => {
    if (saved) {
      return buildTicket({ symbol: saved.symbol, direction: saved.direction, confidence: saved.confidence, thesis: saved.thesis, result: saved.result, mcStart: saved.mcStart, settlesAt: saved.expiresAt });
    }
    return buildTicket({ symbol, direction, confidence, thesis, result: "open" });
  }, [saved, symbol, direction, confidence, thesis]);

  // ticket changes → mascot talks briefly
  useEffect(() => {
    const a = window.setTimeout(() => setMascot("talk"), 0);
    const b = window.setTimeout(() => setMascot("idle"), 900);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [ticket]);

  // "Locked" stamp: replay the v2 stamp animation each time a call is accepted
  useEffect(() => {
    const el = stampRef.current;
    if (!el || !stampKey) return;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }, [stampKey]);

  // Pre-launch: no $FADE contract configured → the desk is closed for everyone (server answers `desk_closed` too).
  const preLaunch = !getPublicEnv().fadeToken;
  const gated = preLaunch || s.status !== "authed";
  const gateText = preLaunch ? MSG.desk_closed : s.status === "connected" ? MSG.desk_gated_nosession : MSG.desk_gated_anon;

  const loadMine = async () => {
    if (!s.address) return;
    try {
      const r = await apiFetch<{ calls: PublicCall[] }>(`/api/calls?address=${s.address}&limit=50`);
      setMine(r.calls);
      setShowMine(true);
    } catch {
      setMine([]);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gated || busy || !mint) return;
    setBusy(true);
    setToast(null);
    try {
      const r = await postJson<{ call: PublicCall; ticket: string; callsLeftToday: number; message: string; excluded: boolean }>("/api/calls", {
        mint, direction, confidence, thesis: thesis.trim() || undefined,
      });
      setSaved(r.call);
      setCallsLeft(r.callsLeftToday);
      setToast({ kind: r.excluded ? "warn" : "ok", text: r.message });
      setMascot(r.excluded ? "lose" : "win");
      setStampKey((k) => k + 1);
      if (!r.excluded) void popConfetti({ origin: { y: 0.6 }, particleCount: 120 });
      setThesis("");
      setDirection("up");
      setConfidence(CONFIDENCE_DEFAULT);
      if (showMine) void loadMine();
    } catch (err) {
      const text = err instanceof ApiClientError ? err.message : MSG.generic;
      setToast({ kind: "err", text });
      setMascot("lose");
      if (err instanceof ApiClientError && err.code === "daily_limit") setCallsLeft(0);
      if (err instanceof ApiClientError && err.status === 401) void s.refresh();
    } finally {
      setBusy(false);
    }
  };

  const noTokens = tokens !== null && tokens.length === 0;

  return (
    <section id="desk" className="wrap sec" aria-labelledby="desk-title">
      <div className="sec-head">
        <div className="row">
          <Reveal className="grid gap-3">
            <span className="label">Call Desk</span>
            <h2 id="desk-title">Put your bad take on the record.</h2>
          </Reveal>
          <Reveal as="p">Fill in a call to see its ticket. Calls lock on submit and settle 24 hours later.</Reveal>
        </div>
      </div>
      <RevealGroup className="desk">
        <div className={`panel ${gated ? "gated" : ""}`} data-reveal-item style={revealIndex(0)}>
          <div className="panel-h">
            <span>New call</span>
            {callsLeft !== null && !gated && <span className="mono">{MSG.calls_left(callsLeft)}</span>}
          </div>
          {gated && (
            <div className="gated-overlay">
              <div>
                <Mascot pose="waiting" alt="Fademan waiting with an hourglass" size="empty" anim="rock" live={false} />
                <p>{gateText}</p>
                {!preLaunch && <ConnectButton className="btn solid" />}
                {s.error && <p className="toast err" role="status">{s.error}</p>}
              </div>
            </div>
          )}
          <form className="call" onSubmit={submit} aria-busy={busy}>
            <div className="field">
              <label htmlFor="token">Token</label>
              <select id="token" value={mint} onChange={(e) => setMint(e.target.value)} disabled={gated || noTokens}>
                {noTokens && <option value="">No tokens are open for calls right now.</option>}
                {tokens?.map((t) => (
                  <option key={t.mint} value={t.mint}>
                    {t.symbol}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span className="field-label" id="dir-label">Direction · next 24h</span>
              <div className="dir" role="radiogroup" aria-labelledby="dir-label">
                <input type="radio" name="dir" id="d-up" value="up" checked={direction === "up"} onChange={() => setDirection("up")} disabled={gated} />
                <label htmlFor="d-up">▲ UP</label>
                <input type="radio" name="dir" id="d-down" value="down" checked={direction === "down"} onChange={() => setDirection("down")} disabled={gated} />
                <label htmlFor="d-down">▼ DOWN</label>
              </div>
            </div>
            <div className="field">
              <label htmlFor="conf">
                Confidence · <span>{confidence}</span>%
              </label>
              <input type="range" id="conf" min={CONFIDENCE_MIN} max={CONFIDENCE_MAX} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} aria-valuetext={`${confidence}%`} disabled={gated} />
            </div>
            <div className="field">
              <label htmlFor="why">One-line thesis (optional)</label>
              <input type="text" id="why" maxLength={THESIS_MAX_LEN} placeholder="Chart looks like a cup. Or a handle." value={thesis} onChange={(e) => setThesis(e.target.value)} disabled={gated} />
            </div>
            <div className="cta">
              <button className="btn red" type="submit" disabled={gated || busy || noTokens || callsLeft === 0}>
                {busy ? "Locking…" : "Lock call"}
              </button>
              {s.status === "authed" && (
                <button className="btn" type="button" onClick={() => (showMine ? setShowMine(false) : void loadMine())}>
                  {showMine ? "Hide my calls" : "View my calls"}
                </button>
              )}
            </div>
            <div className={`toast ${toast?.kind ?? ""}`} role="status">
              {toast?.text ?? ""}
            </div>
          </form>
        </div>
        <div className="panel" data-reveal-item style={revealIndex(1)}>
          <div className="panel-h">
            <span>{saved ? "Your ticket" : "Ticket preview"}</span>
            <span>T+24h settle</span>
          </div>
          <div className="ticket">
            <div className="relative">
              <pre className="paper">
                <TicketText text={ticket} />
              </pre>
              <span className={`stamp ${saved ? "show" : ""}`} ref={stampRef} aria-hidden="true">
                Locked
              </span>
            </div>
            <Mascot pose="analyst" alt={ALT.desk} size="desk" anim="sway" state={mascot} className="desk-art" />
            <p className="dim">{MSG.desk_note}</p>
          </div>
        </div>
      </RevealGroup>
      {showMine && mine && (
        <div className="panel" style={{ marginTop: 20 }}>
          <div className="panel-h">
            <span>My calls</span>
            <span className="mono">{mine.length} total · {MAX_CALLS_PER_DAY} per UTC day</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Token</th><th>Call</th><th>MC at call</th><th>MC at T+24h</th><th>Change</th><th>Result</th></tr>
              </thead>
              <RevealGroup as="tbody" key={mine.length}>
                {mine.length === 0 && (
                  <tr><td colSpan={6} className="co-empty">No calls yet. Lock one above.</td></tr>
                )}
                {mine.map((c, i) => (
                  <tr key={c.id} data-reveal-item style={revealIndex(i)}>
                    <td>{c.symbol}</td>
                    <td className={c.direction === "up" ? "up" : "down"}>{c.direction === "up" ? "▲ UP" : "▼ DOWN"}</td>
                    <td>{formatMcShort(c.mcStart)}</td>
                    <td>{c.result === "excluded" ? "Below min. liquidity" : c.mcEnd !== null ? formatMcShort(c.mcEnd) : "—"}</td>
                    <td>{c.changePct !== null ? `${c.changePct >= 0 ? "+" : ""}${(c.changePct * 100).toFixed(1)}%` : c.result === "open" ? settlesIn(new Date(c.expiresAt)) : "—"}</td>
                    <td><ResultPill result={c.result} /></td>
                  </tr>
                ))}
              </RevealGroup>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

/** Ticket text with the arrows coloured like v2 (`▲ UP` green, `▼ DOWN` red); the text itself is `buildTicket()`. */
function TicketText({ text }: { text: string }) {
  const parts = text.split(/(▲ UP|▼ DOWN)/);
  return (
    <>
      {parts.map((p, i) =>
        p === "▲ UP" ? (
          <span key={i} className="up">{p}</span>
        ) : p === "▼ DOWN" ? (
          <span key={i} className="down">{p}</span>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
