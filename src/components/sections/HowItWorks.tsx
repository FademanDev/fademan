"use client";
/** Template lines 322-333; numbers from rules.ts (T3). Four living mascots, `react` on hover.
 *  Scroll motion 2026-11-09: ≥ 1000px × ≥ 640px the stage pins for `--how-track` (280vh) and steps 1→4 light up as
 *  you scroll (framer `useScroll` → direct DOM class writes, no React re-render of the Mascot trees); otherwise a
 *  plain grid with a staggered reveal (DESIGN_SYSTEM §4 row 3, §6). */
import { useEffect, useRef, useState } from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useReducedMotion } from "@/hooks/useReducedMotion";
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

const PINNED_QUERY = "(min-width: 1000px) and (min-height: 640px)";

export function HowItWorks() {
  const [keys, setKeys] = useState([0, 0, 0, 0]);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const pinned = useMediaQuery(PINNED_QUERY);
  const reduced = useReducedMotion();
  const live = pinned && !reduced;
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!live) return;
    const loop = trackRef.current?.querySelector<HTMLElement>(".loop");
    if (!loop) return;
    const idx = Math.min(STEPS.length - 1, Math.max(0, Math.floor(p * STEPS.length)));
    if (loop.dataset.active !== String(idx)) {
      loop.dataset.active = String(idx);
      loop.querySelectorAll<HTMLElement>(".step").forEach((el, i) => {
        el.classList.toggle("is-active", i === idx);
        el.classList.toggle("is-done", i < idx);
      });
    }
    railRef.current?.style.setProperty("--how-p", p.toFixed(4));
  });

  // leaving the pinned mode (resize, reduced motion) restores the plain grid
  useEffect(() => {
    if (live) return;
    const loop = trackRef.current?.querySelector<HTMLElement>(".loop");
    if (!loop) return;
    delete loop.dataset.active;
    loop.querySelectorAll<HTMLElement>(".step").forEach((el) => el.classList.remove("is-active", "is-done"));
    railRef.current?.style.removeProperty("--how-p");
  }, [live]);

  return (
    <section id="how">
      <div className="how-track" ref={trackRef}>
        <div className="how-stage">
          <Reveal className="sec-head" blur>
            <h2>How a call gets settled</h2>
            <p>Calls lock when you submit them and settle on their own 24 hours later.</p>
          </Reveal>
          <RevealGroup className="loop">
            {STEPS.map((s, i) => (
              <div className="step" key={s.pose} data-reveal-item style={revealIndex(i)} onMouseEnter={() => setKeys((k) => k.map((v, j) => (j === i ? v + 1 : v)))}>
                <span className="n">{i + 1}</span>
                <div className="step-art">
                  <Mascot pose={s.pose} alt={ALT.step[s.pose] ?? s.title} size="step" reactKey={keys[i]} />
                </div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </RevealGroup>
          <div className="how-rail" ref={railRef} aria-hidden="true"><i /></div>
        </div>
      </div>
    </section>
  );
}
