"use client";
/** Live desk stats under the hero (v2 UI 2026-11-10, fademan-v2.html lines 2619-2641). Real numbers from /api/stats
 *  (shared poll) and the UTC countdown; v2's "example data" captions are replaced by what the numbers are. */
import { CountUp } from "@/components/ui/CountUp";
import { Reveal } from "@/components/ui/Reveal";
import { useCountdown } from "@/hooks/useCountdown";
import { useInView } from "@/hooks/useInView";
import { useStats } from "@/hooks/useStats";
import { TOKEN_SYMBOL } from "@/lib/brand";
import { fmtNum } from "@/lib/format";
import { DAILY_POOL } from "@/lib/rules";

const COUNT_MS = 1800;

export function StatsBar() {
  const { stats } = useStats();
  const { text } = useCountdown();
  const { ref, inView } = useInView<HTMLDivElement>("0px 0px -8% 0px", true);
  const acc = stats?.crowdAccuracy24h ?? null;
  const accNote = acc === null ? "no settled calls yet" : acc < 0.5 ? "below a coin flip" : "above a coin flip";

  return (
    <Reveal className="wrap">
      <div className="stats" aria-label="Live desk stats" ref={ref}>
        <div>
          <span className="label">Daily pool</span>
          <CountUp as="b" value={stats ? stats.pool : DAILY_POOL} format={fmtNum} active={inView} durationMs={COUNT_MS} />
          <small>{TOKEN_SYMBOL} · proposed</small>
        </div>
        <div>
          <span className="label">Calls settled today</span>
          <CountUp as="b" value={stats ? stats.settledToday : null} format={fmtNum} active={inView} durationMs={COUNT_MS} />
          <small>since 00:00 UTC</small>
        </div>
        <div>
          <span className="label">Crowd accuracy · 24h</span>
          <CountUp as="b" className={acc !== null && acc < 0.5 ? "down" : undefined} value={acc === null ? null : acc * 100} decimals={1} format={(n) => `${n.toFixed(1)}%`} active={inView} durationMs={COUNT_MS} />
          <small>{accNote}</small>
        </div>
        <div>
          <span className="label">Next distribution</span>
          <b>{text}</b>
          <small>00:00 UTC snapshot</small>
        </div>
      </div>
    </Reveal>
  );
}
