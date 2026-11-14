"use client";
/**
 * Page loader (v2 UI 2026-11-10, fademan-v2.html lines 2516-2531 + 4694-4829).
 * Shown only while html.is-loading is set (src/lib/motion-boot.ts adds it before first paint; without JS it never
 * shows). Progress is real (fonts + hero mascot image), at least 4 s and at most 6.5 s, with a terminal "login" typed
 * against the percentage. On finish the loader's mascot flies (FLIP) onto the hero mascot with a light burst, then
 * hands over to the hero intro (src/lib/client/intro.ts). Reduced motion: no typing, no flight, a short fade.
 * The flight uses a detached clone of the image so React-owned nodes are never moved.
 */
import { useEffect, useRef, useState } from "react";
import { Mascot2D } from "@/components/mascot/Mascot2D";
import { BrandMark } from "@/components/ui/BrandMark";
import { BRAND_NAME, TOKEN_SYMBOL } from "@/lib/brand";
import { gsap, prefersReducedMotion } from "@/lib/client/gsap";
import { loaderActive, playIntro } from "@/lib/client/intro";
import { fmtNum } from "@/lib/format";
import { DAILY_POOL } from "@/lib/rules";

type Step =
  | { at: number; type: true; pre: string; text: string; cls: string; speed: number }
  | { at: number; type: false; html: string; ms?: number }
  | { at: number; wait: true; ms: number; html: string };

// Static markup only (no user data), written with innerHTML exactly like v2.
const STEPS: Step[] = [
  { at: 3, type: true, pre: '<span class="t-b">fademan-desk login:</span> ', text: "fademan", cls: "t-c", speed: 55 },
  { at: 22, type: true, pre: '<span class="t-b">password:</span> ', text: "••••••••••", cls: "t-c", speed: 45 },
  { at: 0, wait: true, ms: 600, html: '<span class="t-m">&gt; checking credentials</span>' },
  { at: 48, type: false, html: '<span class="t-m">&gt; verifying wallet signature…</span>' },
  { at: 60, type: false, html: '<span class="t-g">&gt; ACCESS GRANTED</span> <span class="t-m">· 0 correct calls on record</span>' },
  { at: 70, type: false, html: `<span class="t-m">&gt; daily pool armed ·</span> <span class="t-b">${fmtNum(DAILY_POOL)} ${TOKEN_SYMBOL}</span>` },
  { at: 80, type: false, html: '<span class="t-w">Welcome to The Fade Arena.</span>' },
  { at: 88, type: true, pre: '<span class="t-m">&gt; </span>', text: "be wrong in public. get paid for it.", cls: "t-c", speed: 20 },
];

const MIN_MS = 4000;
const MAX_MS = 6500;

export function Loader() {
  const [gone, setGone] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const numRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const termRef = useRef<HTMLPreElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    const html = document.documentElement;
    // boot fail-safe already released the page (or no boot script): skip straight to the hero
    if (!el || !loaderActive()) {
      playIntro(false);
      const id = window.setTimeout(() => setGone(true), 0);
      return () => window.clearTimeout(id);
    }

    const reduce = prefersReducedMotion();
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));
    const cleanups: Array<() => void> = [];
    let raf = 0;
    let cancelled = false;
    let finished = false;
    let released = false;

    const release = (landed: boolean) => {
      if (released) return;
      released = true;
      html.classList.remove("is-loading");
      setGone(true);
      playIntro(landed);
    };

    // readiness: fonts + the hero image (whichever comes first: both, or MAX_MS)
    let ready = false;
    const heroImg = document.getElementById("hero-mascot") as HTMLImageElement | null;
    const fontsP = document.fonts?.ready ?? Promise.resolve();
    const imgP = new Promise<void>((res) => {
      if (!heroImg || heroImg.complete) return res();
      heroImg.addEventListener("load", () => res(), { once: true });
      heroImg.addEventListener("error", () => res(), { once: true });
    });
    void Promise.all([fontsP, imgP]).then(() => {
      ready = true;
    });
    later(() => {
      ready = true;
    }, MAX_MS);

    // terminal
    const started = STEPS.map(() => 0);
    let termDone = false;
    let waitActive = false;
    const renderTerm = (v: number, now: number, instant: boolean) => {
      let out = "";
      let complete = true;
      waitActive = false;
      for (let i = 0; i < STEPS.length; i++) {
        const st = STEPS[i];
        if (v < st.at && !instant) {
          complete = false;
          break;
        }
        if (!started[i]) started[i] = now;
        if ("wait" in st) {
          const ok = instant || now - started[i] >= st.ms;
          out += st.html + (ok ? ' <span class="t-g">ok</span>' : '<span class="t-dots"></span>') + "\n";
          if (!ok) {
            waitActive = true;
            complete = false;
            break;
          }
          continue;
        }
        if (!st.type) {
          out += st.html + "\n";
          if (!instant && now - started[i] < (st.ms ?? 300)) {
            complete = false;
            break;
          }
          continue;
        }
        const n = instant ? st.text.length : Math.min(st.text.length, Math.floor((now - started[i]) / st.speed));
        out += `${st.pre}<span class="${st.cls}">${st.text.slice(0, n)}</span>\n`;
        if (n < st.text.length) {
          complete = false;
          break;
        }
      }
      if (termRef.current) termRef.current.innerHTML = out + '<span class="t-cur"></span>';
      termDone = complete;
    };
    const paint = (v: number) => {
      if (numRef.current) numRef.current.textContent = String(Math.round(v));
      if (barRef.current) barRef.current.style.width = `${v}%`;
    };

    const finish = () => {
      if (finished || cancelled) return;
      finished = true;
      paint(100);
      renderTerm(100, performance.now(), true);
      later(() => release(false), 3800); // safety net

      const ldImg = stageRef.current?.querySelector("img") ?? null;
      let target: DOMRect | null = null;
      if (!reduce && heroImg && ldImg) {
        heroImg.style.animation = "none"; // measure the resting position, not the float offset
        const r = heroImg.getBoundingClientRect();
        if (r.width > 40 && r.bottom > 0 && r.top < window.innerHeight) target = r;
        else heroImg.style.animation = "";
      }

      if (target && ldImg && heroImg) {
        const b = target;
        const a = ldImg.getBoundingClientRect();
        // detached clone flies; the React-owned loader image just hides
        const fly = document.createElement("img");
        fly.src = heroImg.currentSrc || heroImg.src;
        fly.alt = "";
        fly.setAttribute("aria-hidden", "true");
        Object.assign(fly.style, { position: "fixed", left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, margin: "0", zIndex: "101", pointerEvents: "none" });
        document.body.appendChild(fly);
        ldImg.style.visibility = "hidden";

        const cx = b.left + b.width / 2;
        const cy = b.top + b.height / 2;
        const sz = Math.max(b.width, b.height);
        const made: HTMLElement[] = [fly];
        const circ = (k: number, extra: Partial<CSSStyleDeclaration>) => {
          const d = document.createElement("span");
          Object.assign(d.style, { position: "fixed", left: `${cx}px`, top: `${cy}px`, borderRadius: "50%", pointerEvents: "none", opacity: "0", width: `${sz * k}px`, height: `${sz * k}px`, marginLeft: `${(-sz * k) / 2}px`, marginTop: `${(-sz * k) / 2}px` }, extra);
          document.body.appendChild(d);
          made.push(d);
          return d;
        };
        const burst = circ(1.5, { zIndex: "100", background: "radial-gradient(closest-side, color-mix(in srgb, var(--color-brass-hi) 60%, transparent), color-mix(in srgb, var(--color-wrong) 28%, transparent) 48%, transparent 72%)" });
        const rings = [
          circ(1, { zIndex: "101", border: "2px solid var(--color-brass-hi)", boxShadow: "0 0 24px color-mix(in srgb, var(--color-brass-hi) 60%, transparent)" }),
          circ(1, { zIndex: "101", border: "1px solid var(--color-brass)" }),
          circ(1, { zIndex: "101", border: "1px dashed color-mix(in srgb, var(--color-brass) 75%, transparent)" }),
        ];
        const flash = document.createElement("div");
        Object.assign(flash.style, { position: "fixed", inset: "0", background: "radial-gradient(60% 60% at 50% 50%, color-mix(in srgb, var(--color-wrong) 35%, transparent), transparent 70%)", pointerEvents: "none", zIndex: "100", opacity: "0" });
        document.body.appendChild(flash);
        made.push(flash);
        const removeAll = () => made.forEach((n) => n.remove());
        cleanups.push(removeAll);

        const tl = gsap
          .timeline({ onComplete: removeAll })
          .to(fly, { scale: 1.1, duration: 0.3, ease: "back.out(3)", delay: 0.35 })
          .to(innerRef.current, { opacity: 0, y: -24, duration: 0.45, ease: "power2.in" }, "-=0.05")
          .to(flash, { opacity: 1, duration: 0.35, ease: "power2.out" }, "<")
          .to(el, { opacity: 0, duration: 0.9, ease: "power2.inOut" }, "<0.1")
          .to(fly, { left: b.left, top: b.top, width: b.width, height: b.height, scale: 1, duration: 1.1, ease: "power3.inOut" }, "<")
          .to(flash, { opacity: 0, duration: 0.6, ease: "power2.in" }, "-=0.5")
          .addLabel("land")
          .add(() => {
            heroImg.style.animation = "";
            heroImg.style.opacity = "1";
            fly.remove();
            release(true);
          }, "land")
          .fromTo(burst, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1.1, duration: 0.25, ease: "power2.out", immediateRender: false }, "land")
          .to(burst, { opacity: 0, scale: 1.7, duration: 0.8, ease: "power2.out" }, "land+=0.2")
          .fromTo(rings, { opacity: 0.95, scale: 0.75 }, { opacity: 0, scale: 2.4, duration: 1.05, ease: "power2.out", stagger: 0.14, immediateRender: false }, "land");
        cleanups.push(() => tl.kill());
      } else if (!reduce) {
        const tl = gsap
          .timeline({ onComplete: () => release(false) })
          .to(innerRef.current, { opacity: 0, y: -24, duration: 0.45, ease: "power2.in", delay: 0.5 })
          .to(el, { opacity: 0, duration: 0.7, ease: "power2.inOut" }, "-=0.1");
        cleanups.push(() => tl.kill());
      } else {
        el.style.transition = "opacity .3s";
        el.style.opacity = "0";
        later(() => release(false), 320);
      }
    };

    if (reduce) {
      paint(100);
      renderTerm(100, performance.now(), true);
      later(finish, 900);
    } else {
      const t0 = performance.now();
      let heldMs = 0;
      let lastNow = 0;
      let rampAt = 0;
      const frame = (now: number) => {
        if (finished || cancelled) return;
        if (waitActive && lastNow) heldMs += now - lastNow; // progress pauses while "checking credentials"
        lastNow = now;
        const t = Math.min(1, (now - t0 - heldMs) / MIN_MS);
        const base = 92 * (t * t * (3 - 2 * t)); // smoothstep: slow start, slow finish
        renderTerm(base, now, false);
        let p = base;
        // the last 8% only once the curve is done, assets are ready and the terminal has finished
        if (t >= 1 && ready && termDone) {
          if (!rampAt) rampAt = now;
          p = Math.min(100, 92 + 8 * Math.min(1, (now - rampAt) / 500));
        }
        paint(p);
        if (p >= 100) {
          finish();
          return;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      later(() => {
        if (!finished) finish();
      }, MAX_MS + 2000);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
      cleanups.forEach((fn) => fn());
      if (heroImg) heroImg.style.animation = "";
    };
  }, []);

  if (gone) return null;

  return (
    <div id="loader" ref={rootRef} role="status" aria-live="polite" aria-label={`Loading ${BRAND_NAME}`}>
      <div className="ld-inner" ref={innerRef}>
        <div className="ld-brand">
          <BrandMark size="loader" />
          <span className="brand-name">{BRAND_NAME}</span>
          <span className="brand-tick">{TOKEN_SYMBOL}</span>
        </div>
        <div className="ld-stage" ref={stageRef}>
          <span className="glow" aria-hidden="true" />
          <Mascot2D pose="classic" alt="" size="loader" priority />
        </div>
        <div className="ld-num">
          <span ref={numRef}>0</span>
          <small>%</small>
        </div>
        <div className="ld-bar" aria-hidden="true">
          <i ref={barRef} />
        </div>
        <div className="ld-term" aria-hidden="true">
          <div className="ld-term-h">
            <i />
            <i />
            <i />
            <span>fademan-desk · ssh</span>
          </div>
          <pre className="ld-term-b" ref={termRef} />
        </div>
        <span className="ld-tag">Pays the wrong · Settled on-chain · Robinhood Chain</span>
      </div>
    </div>
  );
}
