"use client";
/** Why hold $FADE (v2 UI 2026-11-10, fademan-v2.html lines 3304-3355). Every number comes from rules.ts (T3
 *  proposals, "final at launch" as the copy says). The pool-share bars grow in once when scrolled into view. */
import { useEffect, useRef } from "react";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { TOKEN_SYMBOL } from "@/lib/brand";
import { gsap, prefersReducedMotion } from "@/lib/client/gsap";
import { fmtNum } from "@/lib/format";
import { revealIndex } from "@/lib/motion";
import { CALL_WINDOW_HOURS, DAILY_POOL, MIN_HOLD_FADE, SHARES_PCT } from "@/lib/rules";

export function WhyHold() {
  const shareRef = useRef<HTMLDivElement | null>(null);

  // bars grow in once the list enters the viewport (v2: ScrollTrigger "top 85%"); IntersectionObserver keeps it
  // correct when content above changes height after load
  useEffect(() => {
    const el = shareRef.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    const bars = Array.from(el.querySelectorAll("i"));
    gsap.set(bars, { width: 0 });
    let tween: gsap.core.Tween | null = null;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        tween = gsap.to(bars, { width: (_i: number, t: HTMLElement) => t.style.getPropertyValue("--w"), duration: 1.1, stagger: 0.06, ease: "power3.out", clearProps: "width" });
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      tween?.kill();
      gsap.set(bars, { clearProps: "width" });
    };
  }, []);

  return (
    <section id="hold" className="wrap sec" aria-labelledby="hold-title">
      <div className="sec-head">
        <div className="row">
          <Reveal className="grid gap-3">
            <span className="label">Why hold {TOKEN_SYMBOL}</span>
            <h2 id="hold-title">
              The only token where <span className="text-wrong italic">losing</span> the argument wins the pool.
            </h2>
          </Reveal>
          <Reveal as="p">
            No staking, no lockups, no vote. Hold the minimum, log your calls, and the desk pays the most wrong wallets every single day. Numbers below are proposed and final at launch.
          </Reveal>
        </div>
      </div>
      <RevealGroup className="tiles">
        <div className="tile" data-reveal-item style={revealIndex(0)}>
          <span className="big">{fmtNum(DAILY_POOL)}</span>
          <h3>{TOKEN_SYMBOL} every day</h3>
          <p>The daily pool. Paid out at 00:00 UTC to the ten most wrong wallets of the previous day. Every payout tx hash is public.</p>
        </div>
        <div className="tile" data-reveal-item style={revealIndex(1)}>
          <span className="big">{fmtNum(MIN_HOLD_FADE)}</span>
          <h3>{TOKEN_SYMBOL} to sit at the desk</h3>
          <p>Hold the minimum and the Call Desk opens. Hold it through settlement, or the call is disqualified and doesn&apos;t count.</p>
        </div>
        <div className="tile" data-reveal-item style={revealIndex(2)}>
          <span className="big red">{SHARES_PCT[0]}%</span>
          <h3>to the #1 most wrong</h3>
          <div className="share" ref={shareRef}>
            {SHARES_PCT.map((s, i) => (
              <div key={i}>
                <span>#{i + 1}</span>
                <i style={{ "--w": `${s * 4}%` } as React.CSSProperties} />
                <span>{s}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="tile" data-reveal-item style={revealIndex(3)}>
          <span className="big">{CALL_WINDOW_HOURS}h</span>
          <h3>settled on market cap</h3>
          <p>Every call locks the token&apos;s market cap when you submit and settles against the market cap {CALL_WINDOW_HOURS} hours later. Prices never come from your browser.</p>
        </div>
      </RevealGroup>
    </section>
  );
}
