"use client";
/** Fade Feed + crowd accuracy (USER_FLOWS §9; v2 UI 2026-11-10, fademan-v2.html lines 3254-3302: semicircle gauge).
 *  Live list from useFeed (Supabase realtime); the gauge fills once the panel is in view. */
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
  const { ref: indexRef, inView: indexInView } = useInView<HTMLDivElement>("0px 0px -30% 0px", true);
  const ARC = 251.3; // length of the 80px-radius half circle in the SVG below
  const dash = acc === null || !indexInView ? ARC : ARC * (1 - acc);

  return (
    <section id="feed" className="wrap sec" aria-labelledby="feed-title">
      <div className="sec-head">
        <div className="row">
          <Reveal className="grid gap-3">
            <span className="label">Live</span>
            <h2 id="feed-title">Fade Feed</h2>
          </Reveal>
          <Reveal as="p">Calls as they settle. The index on the right tracks how often the crowd was right in the last 24 hours.</Reveal>
        </div>
      </div>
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
            <div className="gauge-wrap">
              <svg className="semi" viewBox="0 0 200 106" aria-hidden="true">
                <path className="trk" d="M20 100 A80 80 0 0 1 180 100" />
                <path className="val" d="M20 100 A80 80 0 0 1 180 100" style={{ strokeDashoffset: dash.toFixed(1) }} />
              </svg>
              <CountUp as="span" className="big" value={acc === null ? null : acc * 100} decimals={1} format={(n) => `${n.toFixed(1)}%`} placeholder="—" active={indexInView} />
            </div>
            <p>Below 50% means the crowd lost to a coin flip. Fademan publishes this number daily. It is a scoreboard, not a signal.</p>
            <div className="label">Most faded token today</div>
            <p>
              {stats?.mostFadedToday ? (
                <>
                  <b className="down display" style={{ fontSize: 28 }}>{stats.mostFadedToday.symbol}</b>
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
