"use client";
/** Fade Feed + crowd accuracy (template lines 506-527, USER_FLOWS §9). */
import { EmptyState } from "@/components/ui/EmptyState";
import { useFeed } from "@/hooks/useFeed";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useStats } from "@/hooks/useStats";
import { shortAddress, utcClock } from "@/lib/format";

export function FadeFeed() {
  const { items, status } = useFeed();
  const { stats } = useStats();
  const reduced = useReducedMotion();
  const acc = stats?.crowdAccuracy24h ?? null;

  return (
    <section id="feed">
      <div className="sec-head">
        <h2>Fade Feed</h2>
        <p>Calls as they settle. The index on the right tracks how often the crowd was right in the last 24 hours.</p>
      </div>
      <div className="feed-grid">
        <div className="panel">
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
        <div className="panel">
          <div className="panel-h"><span>Crowd accuracy · 24h</span></div>
          <div className="index">
            <span className="big">{acc === null ? "—" : `${(acc * 100).toFixed(1)}%`}</span>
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
      </div>
    </section>
  );
}
