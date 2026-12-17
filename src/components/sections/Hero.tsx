"use client";
/**
 * Hero (v2 UI 2026-11-10, fademan-v2.html lines 2567-2617 + 3878-3968). Copy from v2; the pool and the #1 share come
 * from rules.ts. Motion (GSAP, off under reduced motion): the intro waits for the page loader (src/lib/client/intro.ts)
 * so the headline rises after the loader's mascot has landed; mouse parallax on the stage and the stickers (fine
 * pointer only); clicking the mascot pops confetti. The CA box shows FADE_CA_DISPLAY (owner 2026-12-18) in EIP-55 form,
 * with the copy fallback; the pre-launch sentence returns if the constant is emptied.
 */
import { useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { toChecksum } from "@/lib/auth/address";
import { CA_PENDING, FADE_CA_DISPLAY, TOKEN_SYMBOL } from "@/lib/brand";
import { popConfetti } from "@/lib/client/confetti";
import { gsap, isTouchOnly, prefersReducedMotion } from "@/lib/client/gsap";
import { loaderActive, onIntro } from "@/lib/client/intro";
import { fmtNum } from "@/lib/format";
import { DAILY_POOL, SHARES_PCT } from "@/lib/rules";

const STAGE_PARTS =
  ".mascot-stage .ring, .mascot-stage .ring2, .mascot-stage .glow";

export function Hero() {
  // Display only (owner 2026-12-18); the desk gate still reads NEXT_PUBLIC_FADE_TOKEN.
  const fadeToken = FADE_CA_DISPLAY ? toChecksum(FADE_CA_DISPLAY) : "";
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const strikeRef = useRef<HTMLSpanElement | null>(null);

  // intro: hidden while the loader covers the page, revealed when it hands over (or right away without a loader)
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const reduce = prefersReducedMotion();
    const header = document.querySelector<HTMLElement>("header.site");
    const ctx = gsap.context(() => {}, hero);
    const hidden = !reduce && loaderActive();
    if (hidden) {
      ctx.add(() => {
        gsap.set(".hero-h1 .w", { yPercent: 115 });
        gsap.set(".hero-in", { opacity: 0, y: 24 });
        gsap.set(".sticker", { opacity: 0 });
        gsap.set("#hero-mascot", { opacity: 0 });
        gsap.set(STAGE_PARTS, { opacity: 0 });
        if (header) gsap.set(header, { opacity: 0 });
      });
    }
    let strikeTimer = 0;
    const off = onIntro((landed) => {
      if (!reduce) {
        ctx.add(() => {
          gsap.set("#hero-mascot", { opacity: 1 });
          if (hidden) {
            if (header)
              gsap.to(header, {
                opacity: 1,
                duration: 0.6,
                ease: "power2.out",
                clearProps: "opacity",
              });
            gsap.to(".hero-h1 .w", {
              yPercent: 0,
              duration: 1.1,
              stagger: 0.13,
              ease: "power4.out",
              delay: 0.05,
            });
            gsap.to(".hero-in", {
              y: 0,
              opacity: 1,
              duration: 0.9,
              stagger: 0.1,
              ease: "power3.out",
              delay: 0.35,
            });
            gsap.to(".sticker", {
              opacity: 1,
              duration: 0.7,
              stagger: 0.15,
              ease: "power2.out",
              delay: 0.7,
            });
            if (landed) {
              gsap.to(STAGE_PARTS, {
                opacity: 1,
                duration: 1,
                ease: "power2.out",
                stagger: 0.08,
                delay: 0.1,
              });
            } else {
              gsap.set(STAGE_PARTS, { opacity: 1 });
              gsap.from(".mascot-stage", {
                scale: 0.85,
                opacity: 0,
                duration: 1.2,
                ease: "power3.out",
                delay: 0.3,
              });
            }
          } else {
            gsap.from(".hero-h1 .w", {
              yPercent: 115,
              duration: 1.1,
              stagger: 0.13,
              ease: "power4.out",
              delay: 0.1,
            });
            gsap.from(".hero-in", {
              y: 24,
              opacity: 0,
              duration: 0.9,
              stagger: 0.1,
              ease: "power3.out",
              delay: 0.5,
            });
            gsap.from(".mascot-stage", {
              scale: 0.85,
              opacity: 0,
              duration: 1.2,
              ease: "power3.out",
              delay: 0.3,
            });
            gsap.from(".sticker", {
              opacity: 0,
              duration: 0.7,
              stagger: 0.15,
              ease: "power2.out",
              delay: 1,
            });
          }
        });
      }
      strikeTimer = window.setTimeout(
        () => strikeRef.current?.classList.add("drawn"),
        reduce ? 0 : 400,
      );
    });
    return () => {
      off();
      window.clearTimeout(strikeTimer);
      ctx.revert();
      if (header) header.style.opacity = "";
    };
  }, []);

  // mouse parallax on the mascot stage + stickers (desktop pointer, motion allowed)
  useEffect(() => {
    const hero = heroRef.current;
    const stage = stageRef.current;
    if (!hero || !stage || prefersReducedMotion() || isTouchOnly()) return;
    const ry = gsap.quickTo(stage, "rotateY", {
      duration: 0.8,
      ease: "power2.out",
    });
    const rx = gsap.quickTo(stage, "rotateX", {
      duration: 0.8,
      ease: "power2.out",
    });
    const stickers = Array.from(
      stage.querySelectorAll<HTMLElement>(".sticker"),
    );
    const sa = stickers.map((el) => ({
      x: gsap.quickTo(el, "x", { duration: 0.9 }),
      y: gsap.quickTo(el, "y", { duration: 0.9 }),
    }));
    const sf: Array<[number, number]> = [
      [-30, -20],
      [22, -30],
      [34, 26],
    ];
    const onMove = (e: MouseEvent) => {
      const r = stage.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
      const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      ry(dx * 14);
      rx(-dy * 10);
      sa.forEach((q, i) => {
        q.x(dx * sf[i][0]);
        q.y(dy * sf[i][1]);
      });
    };
    const onLeave = () => {
      ry(0);
      rx(0);
      sa.forEach((q) => {
        q.x(0);
        q.y(0);
      });
    };
    hero.addEventListener("mousemove", onMove, { passive: true });
    hero.addEventListener("mouseleave", onLeave);
    return () => {
      hero.removeEventListener("mousemove", onMove);
      hero.removeEventListener("mouseleave", onLeave);
      gsap.killTweensOf([stage, ...stickers]);
    };
  }, []);

  const copy = async () => {
    if (!fadeToken) return;
    try {
      await navigator.clipboard.writeText(fadeToken);
    } catch {
      const el = codeRef.current;
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const topShare = fmtNum((DAILY_POOL * SHARES_PCT[0]) / 100);

  return (
    <section className="wrap hero" aria-labelledby="hero-title" ref={heroRef}>
      <div className="grid gap-7 min-w-0">
        <span className="label hero-in">
          Fademan &amp; Co. · Elysium · Est. 2026
        </span>
        <h1 className="hero-h1" id="hero-title">
          <span className="line">
            <span className="w strike" ref={strikeRef}>
              Be right.
            </span>
          </span>{" "}
          <span className="line">
            <span className="w">
              Be <em className="wrong-word">wrong</em>
            </span>
          </span>{" "}
          <span className="line">
            <span className="w">in public.</span>
          </span>
        </h1>
        <p className="lede hero-in">
          Log your own call on a listed token: up or down in the next 24 hours.
          Fademan settles every call against the price at expiry and keeps
          score. The ten wallets with the worst record each day split{" "}
          <b className="text-brass-hi">
            {fmtNum(DAILY_POOL)} {TOKEN_SYMBOL}
          </b>
          . Everyone else gets a live list of who to fade.
        </p>
        <div className="flex gap-3 flex-wrap hero-in">
          <a className="btn red" href="#desk">
            ▼ Log a call
          </a>
          <a className="btn" href="#hall">
            See the Hall of Wrong
          </a>
        </div>
        <div className={`ca hero-in ${fadeToken ? "" : "pending"}`}>
          <span className="label">CA</span>
          <code ref={codeRef}>{fadeToken || CA_PENDING}</code>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={!fadeToken}
            title={fadeToken ? undefined : "Available at launch"}
            aria-live="polite"
          >
            {copied ? "COPIED" : "COPY"}
          </button>
        </div>
      </div>

      <figure
        className="mascot-stage"
        id="stage"
        ref={stageRef}
        onClick={() =>
          void popConfetti({
            particleCount: 60,
            spread: 90,
            origin: { y: 0.5 },
          })
        }
      >
        <div className="ring" aria-hidden="true" />
        <div className="ring2" aria-hidden="true" />
        <div className="glow" aria-hidden="true" />
        <Mascot
          pose="classic"
          alt={ALT.hero}
          size="hero"
          priority
          imgId="hero-mascot"
        >
          <blockquote className="bubble">
            “Trust me. It only goes up.”
            <cite>— Fademan</cite>
          </blockquote>
          <div
            className="placard"
            aria-label="Sign below: 0 correct calls on record"
          >
            Sign below
            <b>0 correct calls on record</b>
          </div>
        </Mascot>
        <span className="sticker a" aria-hidden="true">
          ▲ HYPE UP · <s>RIGHT</s> WRONG
        </span>
        <span className="sticker c" aria-hidden="true">
          WRONG RATE 100%
        </span>
        <span className="sticker b" aria-hidden="true">
          +{topShare} {TOKEN_SYMBOL}
        </span>
      </figure>
    </section>
  );
}
