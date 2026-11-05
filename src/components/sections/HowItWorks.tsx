"use client";
/** Template lines 322-333; numbers from rules.ts (T3). Four living mascots, `react` on hover. */
import { useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { TOKEN_SYMBOL } from "@/lib/brand";
import { fmtNum } from "@/lib/format";
import { MAX_CALLS_PER_DAY, MIN_HOLD_FADE, MIN_SETTLED } from "@/lib/rules";
import type { MascotPose } from "@/types/domain";

const STEPS: Array<{ pose: MascotPose; title: string; text: string }> = [
  { pose: "confident", title: `Hold ${TOKEN_SYMBOL}`, text: `Connect a Robinhood Chain wallet holding at least ${fmtNum(MIN_HOLD_FADE)} ${TOKEN_SYMBOL} to open the desk.` },
  { pose: "crystal", title: "Log a call", text: `Pick a token, call UP or DOWN, set your confidence. Max ${MAX_CALLS_PER_DAY} calls per wallet per day.` },
  { pose: "waiting", title: "Fademan settles", text: "At T+24h the agent reads the on-chain price and marks the call RIGHT or WRONG." },
  { pose: "paper", title: "Worst ten get paid", text: `The daily top 10 by wrong rate (min. ${MIN_SETTLED.today} settled calls) split the airdrop pool.` },
];

export function HowItWorks() {
  const [keys, setKeys] = useState([0, 0, 0, 0]);
  return (
    <section id="how">
      <div className="sec-head">
        <h2>How a call gets settled</h2>
        <p>Calls lock when you submit them and settle on their own 24 hours later.</p>
      </div>
      <div className="loop">
        {STEPS.map((s, i) => (
          <div className="step" key={s.pose} onMouseEnter={() => setKeys((k) => k.map((v, j) => (j === i ? v + 1 : v)))}>
            <span className="n">{i + 1}</span>
            <div className="step-art">
              <Mascot pose={s.pose} alt={ALT.step[s.pose] ?? s.title} size="step" reactKey={keys[i]} />
            </div>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
