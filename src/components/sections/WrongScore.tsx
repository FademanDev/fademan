"use client";
/** Your Wrong Score (USER_FLOWS §5; v2 UI 2026-11-10, fademan-v2.html lines 3014-3119 + 4327-4454). Real scan log;
 *  empty state instead of sample numbers. A fresh verdict pops the mascot in (GSAP) and, at 80+, fires confetti. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import type { MascotAnim } from "@/components/mascot/Mascot2D";
import { popConfetti } from "@/lib/client/confetti";
import { gsap } from "@/lib/client/gsap";
import { ALT } from "@/components/mascot/poses";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { useSession } from "@/components/wallet/SessionProvider";
import { CountUp } from "@/components/ui/CountUp";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
import { useInView } from "@/hooks/useInView";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { apiFetch } from "@/lib/client/api";
import { isSolanaAddress, normalizeAddress } from "@/lib/auth/address";
import { fmtNum, shortAddress } from "@/lib/format";
import { gaugeTone, shareUrl, type MascotState } from "@/lib/score";
import type { MascotPose, Period } from "@/types/domain";

interface ScoreResponse {
  empty?: boolean;
  address: string;
  period: Period;
  score?: number;
  wrongRate?: number;
  verdict?: string;
  line?: string;
  mascot?: MascotPose;
  mascotState?: MascotState;
  stats?: { settled: number; wrong: number; right: number; longestWrongStreak: number; mostWrongAbout: string | null; rankToday: number | null; todaySettled: number; minToday: number; estAirdrop: number };
}

const POSE_ANIM: Partial<Record<MascotPose, MascotAnim>> = { paper: "jump", confident: "bob", waiting: "rock", analyst: "sway" };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function WrongScore() {
  const s = useSession();
  const reduced = useReducedMotion();
  const [period, setPeriod] = useState<Period>("all");
  const [other, setOther] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>(["> waiting for wallet…", "> connect a wallet to be judged."]);
  const [data, setData] = useState<ScoreResponse | null>(null);
  const [flash, setFlash] = useState(0);
  const cardRef = useRef<HTMLElement | null>(null);
  const { ref: numRef, inView: numInView } = useInView<HTMLDivElement>("0px", true);

  const address = target ?? s.address;

  const scan = useCallback(
    async (addr: string, p: Period) => {
      const lines: string[] = [`> wallet ${shortAddress(addr)}`];
      setLog(lines);
      const wait = reduced ? 0 : 380;
      try {
        const r = await apiFetch<ScoreResponse>(`/api/score?address=${addr}&period=${p}`);
        await sleep(wait);
        if (r.empty || !r.stats) {
          setLog([...lines, "> reading settled calls… 0 found", "> nothing to judge yet."]);
          setData(r);
          return;
        }
        setLog((l) => [...l, `> reading settled calls… ${r.stats!.settled} found`]);
        await sleep(wait);
        setLog((l) => [...l, "> checking prices at expiry…"]);
        await sleep(wait);
        setLog((l) => [...l, `> ${r.stats!.wrong} wrong, ${r.stats!.right} right`]);
        await sleep(wait);
        setLog((l) => [...l, "> ranking against today's desk…"]);
        await sleep(wait);
        setLog((l) => [...l, "> verdict ready."]);
        setData(r);
        setFlash((f) => f + 1);
        if ((r.score ?? 0) >= 80) void popConfetti({ particleCount: 160, spread: 100, origin: { y: 0.55 } });
      } catch {
        setLog((l) => [...l, "> Fademan is away from the desk. Try again shortly."]);
      }
    },
    [reduced],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      if (address) void scan(address, period);
      else {
        setData(null);
        setLog(["> waiting for wallet…", "> connect a wallet to be judged."]);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [address, period, scan]);

  const artRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = cardRef.current;
    if (!el || !flash || reduced) return;
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
    const img = artRef.current?.querySelector("img");
    const tween = img ? gsap.fromTo(img, { scale: 0.5, rotation: -15, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.8, ease: "back.out(2.2)", clearProps: "scale,rotation,opacity" }) : null;
    return () => {
      tween?.kill();
    };
  }, [flash, reduced]);

  const judge = (e: React.FormEvent) => {
    e.preventDefault();
    const a = other.trim();
    if (isSolanaAddress(a)) setTarget(normalizeAddress(a));
  };

  const st = data?.stats;
  const hasData = Boolean(data && !data.empty && st);
  const tone = hasData && data?.score !== undefined ? gaugeTone(data.score) : "brass";
  const pose: MascotPose = hasData && data?.mascot ? data.mascot : "waiting";
  const verdictAlt = ALT.verdict[pose] ?? ALT.step[pose] ?? "Fademan";

  return (
    <section id="score" className="wrap sec" aria-labelledby="score-title">
      <div className="sec-head">
        <div className="row">
          <Reveal className="grid gap-3">
            <span className="label">Your Wrong Score</span>
            <h2 id="score-title">
              How wrong are you, <span className="text-wrong italic">officially</span>?
            </h2>
          </Reveal>
          <Reveal as="p">Fademan reads every call your wallet has settled and gives you a score out of 100, a verdict, and your rank. Higher means more wrong.</Reveal>
        </div>
      </div>
      <RevealGroup className="score-grid">
        <div className="panel scan" data-reveal-item style={revealIndex(0)}>
          <div className="panel-h">
            <span>Wallet scan</span>
            <div className="period" role="group" aria-label="Score period">
              {(["today", "week", "all"] as Period[]).map((p) => (
                <button key={p} type="button" className="tab" aria-pressed={period === p} data-selected={period === p} onClick={() => setPeriod(p)}>
                  {p === "today" ? "Today" : p === "week" ? "Week" : "All"}
                </button>
              ))}
            </div>
          </div>
          <div className="scan-body">
            <pre className="scan-log" aria-live="polite">{log.join("\n")}</pre>
            <div className="cta">
              {s.status !== "authed" && <ConnectButton className="btn solid" />}
              {address && (
                <button className="btn" type="button" onClick={() => void scan(address, period)}>
                  Scan again
                </button>
              )}
            </div>
            <form onSubmit={judge} className="cta">
              <label htmlFor="judge" className="visually-hidden">Judge another wallet</label>
              <input type="text" id="judge" placeholder="Judge another wallet (paste an address)" value={other} onChange={(e) => setOther(e.target.value)} style={{ flex: "1 1 240px" }} />
              <button className="btn" type="submit" disabled={!isSolanaAddress(other.trim())}>Judge</button>
              {target && (
                <button className="btn" type="button" onClick={() => { setTarget(null); setOther(""); }}>
                  Back to mine
                </button>
              )}
            </form>
          </div>
        </div>

        <article className="panel score-card" ref={cardRef} aria-live="polite" data-reveal-item style={revealIndex(1)}>
          <div className="panel-h">
            <span>Fademan verdict</span>
            <span className="mono">{address ? shortAddress(address) : "—"}</span>
          </div>
          <div className="sc-body">
            <div className="sc-top">
              <div className="sc-num" ref={numRef}>
                <span className="label">Wrong Score</span>
                <CountUp as="b" value={hasData && data?.score !== undefined ? data.score : null} format={String} placeholder="—" active={numInView} />
                <span className="sc-of">/ 100</span>
              </div>
              <div className="sc-art" ref={artRef}>
                <Mascot pose={pose} alt={verdictAlt} size="verdict" anim={POSE_ANIM[pose]} state={hasData ? (data?.mascotState ?? "idle") : "idle"} />
              </div>
            </div>
            <div className="gauge" aria-hidden="true">
              <i className={tone} style={{ width: hasData ? `${data!.score}%` : "0%" }} />
            </div>
            <h3>{hasData ? data!.verdict : "No verdict yet"}</h3>
            <p className="sc-line">{hasData ? `“${data!.line}”` : "Log a call. Fademan needs at least one settled call to judge you."}</p>
            <dl className="sc-stats">
              <div><dt>Calls settled</dt><dd>{st ? st.settled : "—"}</dd></div>
              <div><dt>Wrong rate</dt><dd className="down">{hasData && data?.wrongRate !== undefined ? `${(data.wrongRate * 100).toFixed(1)}%` : "—"}</dd></div>
              <div><dt>Longest wrong streak</dt><dd>{st ? st.longestWrongStreak : "—"}</dd></div>
              <div><dt>Most wrong about</dt><dd>{st?.mostWrongAbout ?? "—"}</dd></div>
              <div><dt>Rank today</dt><dd>{st ? (st.rankToday !== null ? `#${st.rankToday}` : `Not ranked (${st.todaySettled}/${st.minToday} calls)`) : "—"}</dd></div>
              <div><dt>Est. airdrop</dt><dd>{st ? (st.estAirdrop > 0 ? fmtNum(st.estAirdrop) : "0 (not top 10)") : "—"}</dd></div>
            </dl>
            {hasData && data?.score !== undefined && data.verdict && data.wrongRate !== undefined && (
              <a className="btn" href={shareUrl(data.score, data.verdict, data.wrongRate)} target="_blank" rel="noopener">
                Share on X
              </a>
            )}
          </div>
        </article>
      </RevealGroup>
    </section>
  );
}
