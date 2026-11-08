"use client";
/** Hero (template lines 301-320) + speech bubble and placard as attributed character quotes (owner decision 2026-11-04).
 *  Scroll motion 2026-11-09: kinetic h1 lines (CSS, gated by html[data-motion="on"]) and a light parallax on the
 *  mascot figure (framer motion value → direct DOM write, no re-render of the Mascot tree). */
import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { CA_PENDING } from "@/lib/brand";
import { getPublicEnv } from "@/lib/public-env";
import { toChecksum } from "@/lib/auth/address";
import type { MascotState } from "@/lib/score";

const idx = (i: number) => ({ "--i": i }) as React.CSSProperties;

export function Hero() {
  const { fadeToken } = getPublicEnv();
  // CA box shows and copies the EIP-55 form of the $FADE contract address (empty → CA_PENDING, T2)
  const fadeTokenDisplay = fadeToken ? toChecksum(fadeToken) : "";
  const [copied, setCopied] = useState(false);
  const [state, setState] = useState<MascotState>("talk");
  const [reactKey, setReactKey] = useState(0);
  const codeRef = useRef<HTMLElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);

  // parallax: the mascot lags the page by up to --motion-parallax (72px) while the hero scrolls out; desktop only
  const reduced = useReducedMotion();
  const desktop = useMediaQuery("(min-width: 900px)");
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 72]);

  // hero says "talk" once when ready, then idles (DESIGN_SYSTEM §8)
  useEffect(() => {
    const id = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(id);
  }, []);

  const copy = async () => {
    if (!fadeToken) return;
    try {
      await navigator.clipboard.writeText(fadeTokenDisplay);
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
    setReactKey((k) => k + 1);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <header className="hero" id="top" ref={heroRef}>
      <div className="hero-copy">
        <span className="label" style={idx(0)}>Fademan &amp; Co. · Robinhood Chain · Est. 2026</span>
        <h1>
          <span className="h1-line" style={idx(0)}><span className="strike">Be right.</span></span>
          <br />
          <span className="h1-line" style={idx(1)}>Be <span className="wrong">wrong</span></span>
          <br />
          <span className="h1-line" style={idx(2)}>in public.</span>
        </h1>
        <p className="lede" style={idx(1)}>
          Log your own call on a listed token: up or down in the next 24 hours. Fademan settles every call against the price at expiry and keeps score. The ten wallets with the worst record each day split the airdrop pool. Everyone else gets a live list of who to fade.
        </p>
        <div className="cta" style={idx(2)}>
          <a className="btn solid" href="#desk" onMouseEnter={() => setReactKey((k) => k + 1)}>
            Log a call
          </a>
          <a className="btn" href="#hall">
            See the Hall of Wrong
          </a>
        </div>
        <div className={`ca ${fadeToken ? "" : "pending"}`} style={idx(3)}>
          <span className="label">CA</span>
          <code ref={codeRef}>{fadeTokenDisplay || CA_PENDING}</code>
          <button type="button" onClick={() => void copy()} disabled={!fadeToken} title={fadeToken ? undefined : "Available at launch"} aria-live="polite">
            {copied ? "COPIED" : "COPY"}
          </button>
        </div>
      </div>

      <motion.figure className="mascot" style={reduced || !desktop ? undefined : { y }}>
        <Mascot pose="classic" alt={ALT.hero} size="hero" priority chips state={state} reactKey={reactKey}>
          <blockquote className="bubble">
            “Trust me. It only goes up.”
            <cite>— Fademan</cite>
          </blockquote>
          <div className="placard" aria-label="Sign below: 0 correct calls on record">
            Sign below
            <b>0 correct calls on record</b>
          </div>
        </Mascot>
      </motion.figure>
    </header>
  );
}
