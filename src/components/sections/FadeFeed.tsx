"use client";
/** Fade Feed + crowd accuracy (template lines 506-527, USER_FLOWS §9). */
import { CountUp } from "@/components/ui/CountUp";
import { EmptyState } from "@/components/ui/EmptyState";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
import { useInView } from "@/hooks/useInView";
import { useFeed } from "@/hooks/useFeed";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useStats } from "@/hooks/useStats";
import { shortAddress, utcClock } from "@/lib/format";

export function FadeFeed() {
  const { items, status } = useFeed();
  const { stats } = useStats();
  const reduced = useReducedMotion();
  const acc = stats?.crowdAccuracy24h ?? null;
  const { ref: indexRef, inView: indexInView } = useInView<HTMLDivElement>("0px", true);

  return (
    <section id="feed">
      <Reveal className="sec-head" blur>
        <h2>Fade Feed</h2>
        <p>Calls as they settle. The index on the right tracks how often the crowd was right in the last 24 hours.</p>
      </Reveal>
      <RevealGroup className="feed-grid">
        <div className="panel" data-reveal-item style={revealIndex(0)}>
          <div className="panel-h">
            <span><i className={`dot ${status === "live" && !reduced ? "" : "still"}`} />{status === "reconnecting" || status === "offline" ? "Reconnecting…" : "Settling now"}</span>
            {status === "live" && <span className="tag">LIVE</span>}
          </div>
          {items.length === 0 ? (
            <EmptyState pose="waiting" title="Nothing settled yet" text="Nothing has settled in the last 24 hours. Calls appear here the moment Fademan marks them." />
          ) : (
            <ul className="feed" aria-live="polite">
              {items.map((it) => (
                <li key={`${it.id}:${it.result}`} className={it.isNew && !reduced ? "new" : ""}>
                  <span className="t">{utcClock(new Date(it.at))}</span>
                  <span className="msg">
                    {shortAddress(it.address)} called <b>{it.symbol}</b> {it.direction === "up" ? "▲UP" : "▼DOWN"}
                  </span>
                  <span className={`verdict ${it.result === "right" ? "up" : it.result === "wrong" ? "down" : "dim"}`}>{it.result.toUpperCase()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="panel" data-reveal-item style={revealIndex(1)}>
          <div className="panel-h"><span>Crowd accuracy · 24h</span></div>
          <div className="index" ref={indexRef}>
            <CountUp as="span" className="big" value={acc === null ? null : acc * 100} decimals={1} format={(n) => `${n.toFixed(1)}%`} placeholder="—" active={indexInView} />
            <div className="gauge" aria-hidden="true"><i style={{ width: acc === null ? "0%" : `${acc * 100}%` }} /></div>
            <p>Below 50% means the crowd lost to a coin flip. Fademan publishes this number daily. It is a scoreboard, not a signal.</p>
            <div className="label">Most faded token today</div>
            <p>
              {stats?.mostFadedToday ? (
                <>
                  <b className="down faded">{stats.mostFadedToday.symbol}</b>
                  <span className="dim"> · {Math.round(stats.mostFadedToday.wrongRate * 100)}% of calls wrong</span>
                </>
              ) : (
                <span className="dim">{acc === null ? "No settled calls in the last 24h." : "No token qualified yet."}</span>
              )}
            </p>
          </div>
        </div>
      </RevealGroup>
    </section>
  );
}
