"use client";
/** Hall of Wrong + Next distribution (USER_FLOWS §6; v2 UI 2026-11-10, fademan-v2.html lines 3121-3252 + 4160-4293).
 *  The podium shows the real top three of *today's* board (empty seats show "—"); rows stagger in on tab change. */
import { Fragment, useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/ui/CountUp";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Pill";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { gsap, prefersReducedMotion } from "@/lib/client/gsap";
import { useInView } from "@/hooks/useInView";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { useSession } from "@/components/wallet/SessionProvider";
import { useCountdown } from "@/hooks/useCountdown";
import { useStats } from "@/hooks/useStats";
import { apiFetch } from "@/lib/client/api";
import { TOKEN_SYMBOL } from "@/lib/brand";
import { fmtNum, shortAddress, utcDayTime } from "@/lib/format";
import { DAILY_POOL, MIN_SETTLED } from "@/lib/rules";
import type { MascotAnim } from "@/components/mascot/Mascot2D";
import type { MascotPose } from "@/types/domain";
import { WalletCalls } from "@/components/sections/WalletCalls";
import type { Period } from "@/types/domain";

interface Row {
  rank: number;
  address: string;
  calls: number;
  wrongRate: number;
  wrongStreak: number;
  poolShare?: number;
  estFade?: number;
  daysInTop10?: number;
  fadeEarned?: number;
  excludedFromPool: boolean;
}
interface Board {
  period: Period;
  minCalls: number;
  payoutMode: string;
  testRules?: boolean;
  rows: Row[];
}

const NOTE: Record<Period, (min: number) => string> = {
  today: (min) => `Ranked by wrong rate across today's settled calls, minimum ${min} calls. Ties go to the wallet with more calls.`,
  week: (min) => `Ranked by wrong rate across this week's settled calls, minimum ${min} calls.`,
  all: (min) => `Ranked by wrong rate across every settled call since launch, minimum ${min} calls.`,
};
const PERIOD_WORD: Record<Period, string> = { today: "today", week: "this week", all: "yet" };

/** Podium seats in display order: #2, #1 (centre), #3, as in v2. */
const SEATS: Array<{ rank: number; pose: MascotPose; anim: MascotAnim; sparkle?: boolean; label: string }> = [
  { rank: 2, pose: "paper", anim: "jump", label: "Rank #2" },
  { rank: 1, pose: "hall", anim: "float", sparkle: true, label: "#1 Most wrong" },
  { rank: 3, pose: "confident", anim: "bob", label: "Rank #3" },
];

export function HallOfWrong() {
  const [period, setPeriod] = useState<Period>("today");
  const [loaded, setLoaded] = useState<{ period: Period; board: Board | null; error: boolean }>({ period: "today", board: null, error: false });
  const board = loaded.period === period ? loaded.board : null;
  const error = loaded.period === period && loaded.error;
  const { text, progress } = useCountdown();
  const { stats } = useStats();
  const s = useSession();
  const { ref: sideRef, inView: sideInView } = useInView<HTMLDivElement>("0px", true);
  const [open, setOpen] = useState<string | null>(null);
  const [today, setToday] = useState<Board | null>(null);
  const bodyRef = useRef<HTMLTableSectionElement | null>(null);

  useEffect(() => {
    let alive = true;
    apiFetch<Board>(`/api/leaderboard?period=${period}`)
      .then((b) => {
        if (!alive) return;
        setLoaded({ period, board: b, error: false });
        if (period === "today") setToday(b);
      })
      .catch(() => alive && setLoaded({ period, board: null, error: true }));
    return () => {
      alive = false;
    };
  }, [period]);

  // v2: rows slide in on every tab change
  useEffect(() => {
    const rows = bodyRef.current?.querySelectorAll(":scope > tr:not(.calls-row)");
    if (!board || !rows?.length || prefersReducedMotion()) return;
    const tween = gsap.from(rows, { opacity: 0, x: -14, duration: 0.45, stagger: 0.04, ease: "power2.out", clearProps: "opacity,transform" });
    return () => {
      tween.kill();
    };
  }, [board]);

  const dry = (board?.payoutMode ?? stats?.payoutMode) === "dry_run";
  const testRules = board?.testRules ?? stats?.testRules ?? false;
  const minFor = (p: Period) => (board && board.period === p ? board.minCalls : MIN_SETTLED[p]);

  return (
    <section id="hall" className="wrap sec" aria-labelledby="hall-title">
      <div className="sec-head">
        <div className="row">
          <Reveal className="flex items-end gap-4">
            <Mascot pose="hall" alt={ALT.headHall} size="head" anim="float" sparkle live={false} className="head-mascot" />
            <div className="grid gap-3">
              <span className="label">Leaderboard</span>
              <h2 id="hall-title">Hall of Wrong</h2>
            </div>
          </Reveal>
          <Reveal as="p">{NOTE[period](minFor(period))}</Reveal>
        </div>
      </div>
      <Reveal className="distro panel">
        <div className="distro-main">
          <span className="label">Next distribution</span>
          <b className="distro-time">{text}</b>
          <div className="gauge distro-bar" aria-hidden="true"><i style={{ width: `${(progress * 100).toFixed(2)}%` }} /></div>
          <p className="dim">Snapshot at 00:00 UTC. The top 10 are paid from the daily pool within the hour.</p>
        </div>
        <div className="distro-side" ref={sideRef}>
          <div><span className="label">Daily pool</span><CountUp as="b" value={stats ? stats.pool : null} format={fmtNum} placeholder={fmtNum(DAILY_POOL)} active={sideInView} /><span className="dim text-xs">{TOKEN_SYMBOL} · proposed</span></div>
          <div><span className="label">Calls settled today</span><CountUp as="b" value={stats ? stats.settledToday : null} format={fmtNum} placeholder="—" active={sideInView} /></div>
          <div>
            <span className="label">Last payout</span>
            <b>{stats?.lastPayout ? (stats.lastPayout.dryRun ? "dry run" : utcDayTime(new Date(stats.lastPayout.paidAt ?? stats.lastPayout.day))) : "--"}</b>
            <span className="dim text-xs">{stats?.lastPayout ? `${stats.lastPayout.dryRun ? `${stats.lastPayout.day} · ` : ""}to ${stats.lastPayout.wallets} wallets` : "to 10 wallets"}</span>
          </div>
        </div>
      </Reveal>

      <RevealGroup className="podium" aria-label="Today's top three">
        {SEATS.map((seat, i) => {
          const r = today?.rows.find((x) => x.rank === seat.rank) ?? null;
          return (
            <div className={`pod ${seat.rank === 1 ? "first" : ""} ${r ? "" : "empty-seat"}`} key={seat.rank} data-reveal-item style={{ "--i": i } as React.CSSProperties}>
              <span className="clip"><span className="rk">{seat.label}</span></span>
              <Mascot pose={seat.pose} alt="" size="pod" anim={seat.anim} sparkle={seat.sparkle} live={false} />
              <span className="w">{r ? shortAddress(r.address) : "Open seat"}</span>
              <span className="rate">{r ? `${(r.wrongRate * 100).toFixed(0)}%` : "—"}</span>
              <span className="amt">
                {r ? (
                  <>
                    {fmtNum(r.estFade ?? 0)} {TOKEN_SYMBOL} <small>· {r.calls} calls · {r.poolShare ?? 0}% of pool</small>
                  </>
                ) : (
                  <small>{today ? `Needs ${today.minCalls} settled calls today` : "—"}</small>
                )}
              </span>
            </div>
          );
        })}
      </RevealGroup>

      <Reveal className="panel">
        <div className="tabs" role="tablist" aria-label="Leaderboard period">
          {(["today", "week", "all"] as Period[]).map((p) => (
            <button key={p} role="tab" type="button" className="tab" id={`tab-${p}`} aria-selected={period === p} aria-controls="hall-panel" onClick={() => setPeriod(p)}>
              {p === "today" ? "Today" : p === "week" ? "This Week" : "All Time"}
            </button>
          ))}
          {(dry || testRules) && (
            <span className="tags">
              {testRules && <span className="tag" title="Fast test rules are active: 1h calls, lower minimums. Not the launch rules.">TEST RULES</span>}
              {dry && <span className="tag">DRY RUN</span>}
            </span>
          )}
        </div>
        <div id="hall-panel" role="tabpanel" aria-labelledby={`tab-${period}`}>
          {error && <EmptyState pose="analyst" title="The hall is closed for a moment" text="Fademan couldn't read the leaderboard. Try again shortly." />}
          {!error && board === null && <Skeleton rows={6} />}
          {board && board.rows.length === 0 && (
            <EmptyState pose="hall" title="Nobody is wrong enough yet" text={`No wallet has reached ${board.minCalls} settled calls ${PERIOD_WORD[period]} yet. The hall opens when they do.`} />
          )}
          {board && board.rows.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th><th>Wallet</th><th>Calls</th><th>Wrong rate</th><th>Wrong streak</th>
                    {period === "today" ? <><th>Pool share</th><th>Est. {TOKEN_SYMBOL}</th></> : <><th>Days in top 10</th><th>{TOKEN_SYMBOL} earned</th></>}
                  </tr>
                </thead>
                <tbody ref={bodyRef}>
                  {board.rows.map((r) => (
                    <Fragment key={r.address}>
                    <tr className={r.address === s.address ? "me" : ""}>
                      <td className="rank">{r.rank}</td>
                      <td>
                        <button type="button" className="row-toggle" aria-expanded={open === r.address} aria-controls={`calls-${r.rank}`} onClick={() => setOpen((v) => (v === r.address ? null : r.address))}>
                          {shortAddress(r.address)} <span aria-hidden="true">{open === r.address ? "▴" : "▾"}</span>
                        </button>
                        {r.excludedFromPool && <> <span className="pill ex">NOT IN POOL</span></>}
                      </td>
                      <td>{r.calls}</td>
                      <td className="down">{(r.wrongRate * 100).toFixed(1)}%<i className="bar" style={{ width: `${Math.round(r.wrongRate * 60)}px` }} /></td>
                      <td>{r.wrongStreak}</td>
                      {period === "today" ? (
                        <><td>{r.poolShare ?? 0}%</td><td>{fmtNum(r.estFade ?? 0)}</td></>
                      ) : (
                        <><td>{r.daysInTop10 ?? 0}</td><td>{fmtNum(r.fadeEarned ?? 0)}</td></>
                      )}
                    </tr>
                    {open === r.address && (
                      <tr className="calls-row" id={`calls-${r.rank}`}>
                        <td colSpan={7}><WalletCalls address={r.address} /></td>
                      </tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {dry && period !== "today" && <p className="dim" style={{ padding: "12px 18px" }}>Payouts are in dry run.</p>}
            </div>
          )}
        </div>
      </Reveal>
    </section>
  );
}
