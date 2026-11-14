/** Two tilted marquees between the hero and How it works (v2 UI 2026-11-10, fademan-v2.html lines 2643-2649 +
 *  3825-3848). Decorative (aria-hidden); numbers come from rules.ts. Server component; CSS animation only. */
import { TOKEN_SYMBOL } from "@/lib/brand";
import { fmtNum } from "@/lib/format";
import { CALL_WINDOW_HOURS, DAILY_POOL, TOP_N } from "@/lib/rules";

const M1 = ["WRONG", "WRONG", "WRONG", "FADE ME", "WRONG", "WRONG", "0 CORRECT CALLS", "WRONG"];
const M2 = [
  `${fmtNum(DAILY_POOL)} ${TOKEN_SYMBOL} DAILY`,
  `TOP ${TOP_N} MOST WRONG GET PAID`,
  `SETTLED AT T+${CALL_WINDOW_HOURS}H`,
  "ROBINHOOD CHAIN",
  "NO KYC · NO DEPOSIT",
  "CALLS LOCK ON SUBMIT",
];

export function Marquee() {
  const one = [...M1, ...M1];
  const two = [...M2, ...M2];
  return (
    <>
      <div className="marq" aria-hidden="true">
        <div className="marq-track">
          {one.map((s, i) => (
            <span key={i}>
              {s} <i>✦</i>
            </span>
          ))}
        </div>
      </div>
      <div className="marq two" aria-hidden="true">
        <div className="marq-track">
          {two.map((s, i) => (
            <span key={i}>{s} ·</span>
          ))}
        </div>
      </div>
    </>
  );
}
