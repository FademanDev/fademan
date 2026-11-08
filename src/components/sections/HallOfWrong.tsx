"use client";
/** Hall of Wrong + Next distribution (template lines 473-504, USER_FLOWS §6). */
import { useEffect, useState } from "react";
import { CountUp } from "@/components/ui/CountUp";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Pill";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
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
  rows: Row[];
}

const NOTE: Record<Period, string> = {
  today: `Ranked by wrong rate across today's settled calls, minimum ${MIN_SETTLED.today} calls. Ties go to the wallet with more calls.`,
  week: `Ranked by wrong rate across this week's settled calls, minimum ${MIN_SETTLED.week} calls.`,
  all: `Ranked by wrong rate across every settled call since launch, minimum ${MIN_SETTLED.all} calls.`,
};
const PERIOD_WORD: Record<Period, string> = { today: "today", week: "this week", all: "yet" };

export function HallOfWrong() {
  const [period, setPeriod] = useState<Period>("today");
  const [loaded, setLoaded] = useState<{ period: Period; board: Board | null; error: boolean }>({ period: "today", board: null, error: false });
  const board = loaded.period === period ? loaded.board : null;
  const error = loaded.period === period && loaded.error;
  const { text, progress } = useCountdown();
  const { stats } = useStats();
  const s = useSession();
  const { ref: sideRef, inView: sideInView } = useInView<HTMLDivElement>("0px", true);

  useEffect(() => {
    let alive = true;
    apiFetch<Board>(`/api/leaderboard?period=${period}`)
      .then((b) => alive && setLoaded({ period, board: b, error: false }))
      .catch(() => alive && setLoaded({ period, board: null, error: true }));
    return () => {
      alive = false;
    };
  }, [period]);

  const dry = (board?.payoutMode ?? stats?.payoutMode) === "dry_run";

  return (
    <section id="hall">
      <Reveal className="sec-head" blur>
        <div className="head-art">
          <Mascot pose="hall" alt={ALT.headHall} size="head" live={false} />
          <h2>Hall of Wrong</h2>
        </div>
        <p>{NOTE[period]}</p>
      </Reveal>
      <Reveal className="distro panel">
        <div className="distro-main">
          <span className="label">Next distribution</span>
          <b className="distro-time">{text}</b>
          <div className="gauge distro-bar" aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <p className="dim">Snapshot at 00:00 UTC. The top 10 are paid from the daily pool within the hour.</p>
        </div>
        <div className="distro-side" ref={sideRef}>
          <div><span className="label">Daily pool</span><CountUp as="b" value={stats ? stats.pool : null} format={fmtNum} placeholder={fmtNum(DAILY_POOL)} active={sideInView} /><span className="dim">{TOKEN_SYMBOL}</span></div>
          <div><span className="label">Calls settled today</span><CountUp as="b" value={stats ? stats.settledToday : null} format={fmtNum} placeholder="—" active={sideInView} /></div>
          <div>
            <span className="label">Last payout</span>
            <b>{stats?.lastPayout ? (stats.lastPayout.dryRun ? "dry run" : utcDayTime(new Date(stats.lastPayout.paidAt ?? stats.lastPayout.day))) : "--"}</b>
            <span className="dim">{stats?.lastPayout ? `${stats.lastPayout.dryRun ? `${stats.lastPayout.day} · ` : ""}to ${stats.lastPayout.wallets} wallets` : "to 10 wallets"}</span>
          </div>
        </div>
      </Reveal>
      <Reveal className="panel" delayMs={120}>
        <div className="tabs" role="tablist" aria-label="Leaderboard period">
          {(["today", "week", "all"] as Period[]).map((p) => (
            <button key={p} role="tab" type="button" className="tab" id={`tab-${p}`} aria-selected={period === p} aria-controls="hall-panel" onClick={() => setPeriod(p)}>
              {p === "today" ? "Today" : p === "week" ? "This Week" : "All Time"}
            </button>
          ))}
          {dry && <span className="tag" style={{ marginLeft: "auto" }}>DRY RUN</span>}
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
                <RevealGroup as="tbody" key={period}>
                  {board.rows.map((r, i) => (
                    <tr key={r.address} className={r.address === s.address ? "me" : ""} data-reveal-item style={revealIndex(i)}>
                      <td className="rank">{r.rank}</td>
                      <td>{shortAddress(r.address)}{r.excludedFromPool && <> <span className="pill ex">NOT IN POOL</span></>}</td>
                      <td>{r.calls}</td>
                      <td className="down">{(r.wrongRate * 100).toFixed(1)}%<i className="bar" style={{ width: `${Math.round(r.wrongRate * 60)}px` }} /></td>
                      <td>{r.wrongStreak}</td>
                      {period === "today" ? (
                        <><td>{r.poolShare ?? 0}%</td><td>{fmtNum(r.estFade ?? 0)}</td></>
                      ) : (
                        <><td>{r.daysInTop10 ?? 0}</td><td>{fmtNum(r.fadeEarned ?? 0)}</td></>
                      )}
                    </tr>
                  ))}
                </RevealGroup>
              </table>
              {dry && period !== "today" && <p className="dim" style={{ padding: "12px 18px" }}>Payouts are in dry run.</p>}
            </div>
          )}
        </div>
      </Reveal>
    </section>
  );
}
