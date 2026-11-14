"use client";
/**
 * How it works (v2 UI 2026-11-10, fademan-v2.html lines 2651-2773 + 4012-4120): four swipeable cards with dots, a
 * progress rail, prev/next buttons, scroll-snap, mouse drag and arrow keys. Numbers come from rules.ts.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import type { MascotAnim } from "@/components/mascot/Mascot2D";
import { ALT } from "@/components/mascot/poses";
import { Reveal } from "@/components/ui/Reveal";
import { TOKEN_SYMBOL } from "@/lib/brand";
import { prefersReducedMotion } from "@/lib/client/gsap";
import { fmtNum } from "@/lib/format";
import { CALL_WINDOW_HOURS, MAX_CALLS_PER_DAY, MIN_HOLD_FADE, MIN_SETTLED, VOID_THRESHOLD } from "@/lib/rules";
import type { MascotPose } from "@/types/domain";

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const countWord = (n: number) => WORDS[n] ?? String(n);

const STEPS: Array<{ k: string; pose: MascotPose; anim: MascotAnim; glint?: boolean; title: string; text: string }> = [
  {
    k: "STEP 01 · HOLD",
    pose: "confident",
    anim: "bob",
    title: `Hold ${TOKEN_SYMBOL}`,
    text: `Connect a Robinhood Chain wallet holding at least ${fmtNum(MIN_HOLD_FADE)} ${TOKEN_SYMBOL} and the Call Desk opens. No KYC, no deposit, no approvals.`,
  },
  {
    k: "STEP 02 · CALL",
    pose: "crystal",
    anim: "sway",
    glint: true,
    title: "Log a call",
    text: `Pick a token, call UP or DOWN, set your confidence. ${countWord(MAX_CALLS_PER_DAY)} calls per wallet per day, one per token. Once locked, it's locked.`,
  },
  {
    k: "STEP 03 · WAIT",
    pose: "waiting",
    anim: "rock",
    title: "Fademan settles",
    text: `At T+${CALL_WINDOW_HOURS}h the server reads the on-chain market cap and marks the call RIGHT or WRONG. Flat within ±${(VOID_THRESHOLD * 100).toFixed(1)}% is a void.`,
  },
  {
    k: "STEP 04 · PAID",
    pose: "paper",
    anim: "jump",
    title: "Worst ten get paid",
    text: `Every day at 00:00 UTC the ten wallets with the highest wrong rate (min. ${MIN_SETTLED.today} settled calls) split the pool. Being wrong finally pays.`,
  },
];

export function HowItWorks() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const [idx, setIdx] = useState(0);

  const cards = useCallback(() => Array.from(trackRef.current?.querySelectorAll<HTMLElement>(".hiw-card") ?? []), []);
  const step = useCallback(() => {
    const c = cards();
    const t = trackRef.current;
    return c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : (t?.clientWidth ?? 1);
  }, [cards]);
  const current = useCallback(() => {
    const t = trackRef.current;
    if (!t) return 0;
    return Math.max(0, Math.min(STEPS.length - 1, Math.round(t.scrollLeft / step())));
  }, [step]);
  const go = useCallback(
    (i: number) => {
      const t = trackRef.current;
      if (!t) return;
      const n = Math.max(0, Math.min(STEPS.length - 1, i));
      t.scrollTo({ left: n * step(), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    },
    [step],
  );

  useEffect(() => {
    const t = trackRef.current;
    if (!t) return;
    const update = () => {
      const max = t.scrollWidth - t.clientWidth;
      if (railRef.current) railRef.current.style.width = `${max > 0 ? Math.min(100, (t.scrollLeft / max) * 100) : 100}%`;
      setIdx(current());
    };
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    };
    t.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update);
    update();

    // mouse drag to scroll (desktop)
    let down = false;
    let moved = false;
    let sx = 0;
    let sl = 0;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      down = true;
      moved = false;
      sx = e.clientX;
      sl = t.scrollLeft;
      t.style.scrollSnapType = "none";
      t.style.cursor = "grabbing";
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 4) moved = true;
      t.scrollLeft = sl - dx;
    };
    const onUp = () => {
      if (!down) return;
      down = false;
      t.style.cursor = "";
      t.style.scrollSnapType = "";
      if (moved) go(current());
    };
    const onClick = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        moved = false;
      }
    };
    t.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    t.addEventListener("click", onClick, true);
    return () => {
      cancelAnimationFrame(raf);
      t.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", update);
      t.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      t.removeEventListener("click", onClick, true);
    };
  }, [current, go]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(current() + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(current() - 1);
    }
  };

  return (
    <section id="how" className="sec" aria-labelledby="how-title" style={{ paddingTop: 40 }}>
      <div className="wrap hiw-pin">
        <div className="sec-head" style={{ marginBottom: 0 }}>
          <div className="row">
            <Reveal className="grid gap-3">
              <span className="label">How it works</span>
              <h2 id="how-title">
                Four steps from <span className="text-muted">confident</span> to <span className="text-wrong italic">paid</span>.
              </h2>
            </Reveal>
            <Reveal as="p">Calls lock when you submit them and settle on their own {CALL_WINDOW_HOURS} hours later. Swipe the cards or use the arrows.</Reveal>
          </div>
          <div className="hiw-bar">
            <div className="hiw-dots" aria-label="Steps">
              {STEPS.map((s, i) => (
                <button key={s.k} type="button" aria-label={`Step ${i + 1}`} aria-current={idx === i ? "true" : "false"} onClick={() => go(i)} />
              ))}
            </div>
            <div className="rail" aria-hidden="true">
              <i ref={railRef} />
            </div>
            <div className="hiw-nav">
              <button className="hiw-btn" type="button" aria-label="Previous step" disabled={idx <= 0} onClick={() => go(current() - 1)}>
                &larr;
              </button>
              <button className="hiw-btn" type="button" aria-label="Next step" disabled={idx >= STEPS.length - 1} onClick={() => go(current() + 1)}>
                &rarr;
              </button>
            </div>
          </div>
        </div>
        <div className="hiw-track" ref={trackRef} tabIndex={0} onKeyDown={onKey} role="region" aria-label="How it works steps">
          {STEPS.map((s, i) => (
            <article className="hiw-card" data-n={i + 1} key={s.k}>
              <div>
                <span className="k">{s.k}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
              <div className="art">
                <Mascot pose={s.pose} alt={ALT.step[s.pose] ?? s.title} size="step" anim={s.anim} glint={s.glint} />
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
