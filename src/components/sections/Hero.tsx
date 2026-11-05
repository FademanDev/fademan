"use client";
/** Hero (template lines 301-320) + speech bubble and placard as attributed character quotes (owner decision 2026-11-04). */
import { useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { getPublicEnv } from "@/lib/public-env";
import { toChecksum } from "@/lib/auth/address";
import type { MascotState } from "@/lib/score";

export function Hero() {
  const { fadeToken } = getPublicEnv();
  // CA box shows and copies the EIP-55 form of the $FADE contract address (empty → "Announced at launch", T2)
  const fadeTokenDisplay = fadeToken ? toChecksum(fadeToken) : "";
  const [copied, setCopied] = useState(false);
  const [state, setState] = useState<MascotState>("talk");
  const [reactKey, setReactKey] = useState(0);
  const codeRef = useRef<HTMLElement | null>(null);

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
    <header className="hero" id="top">
      <div className="hero-copy">
        <span className="label">Fademan &amp; Co. · Robinhood Chain · Est. 2026</span>
        <h1>
          <span className="strike">Be right.</span>
          <br />
          Be <span className="wrong">wrong</span>
          <br />
          in public.
        </h1>
        <p className="lede">
          Log your own call on a listed token: up or down in the next 24 hours. Fademan settles every call against the price at expiry and keeps score. The ten wallets with the worst record each day split the airdrop pool. Everyone else gets a live list of who to fade.
        </p>
        <div className="cta">
          <a className="btn solid" href="#desk" onMouseEnter={() => setReactKey((k) => k + 1)}>
            Log a call
          </a>
          <a className="btn" href="#hall">
            See the Hall of Wrong
          </a>
        </div>
        <div className="ca">
          <span className="label">CA</span>
          <code ref={codeRef}>{fadeTokenDisplay || "Announced at launch"}</code>
          <button type="button" onClick={() => void copy()} disabled={!fadeToken} aria-live="polite">
            {copied ? "COPIED" : "COPY"}
          </button>
        </div>
      </div>

      <figure className="mascot">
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
      </figure>
    </header>
  );
}
