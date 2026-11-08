"use client";
import { useEffect, useRef, useState } from "react";
import { BRAND_NAME, TOKEN_SYMBOL } from "@/lib/brand";
import { ConnectButton } from "@/components/wallet/ConnectButton";

const LINKS = [
  ["#how", "How it works"],
  ["#desk", "Call Desk"],
  ["#hall", "Hall of Wrong"],
  ["#feed", "Fade Feed"],
  ["#callouts", "Callouts"],
  ["#score", "Wrong Score"],
  ["#cast", "The Desk"],
] as const;

/** Primary nav. ≥ 900px it sticks under the tape and turns compact (blur + smaller brand) once the page has
 *  scrolled past the 40px sentinel; below 900px it is static and no observer is attached (DESIGN_SYSTEM §3.5). */
export function Nav() {
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const sentinelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const mq = window.matchMedia("(min-width: 900px)");
    let io: IntersectionObserver | null = null;
    const attach = () => {
      io?.disconnect();
      io = null;
      if (!mq.matches) {
        setCompact(false);
        return;
      }
      io = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting), { threshold: 0 });
      io.observe(el);
    };
    attach();
    mq.addEventListener("change", attach);
    return () => {
      mq.removeEventListener("change", attach);
      io?.disconnect();
    };
  }, []);

  return (
    <>
      <i className="nav-sentinel" ref={sentinelRef} aria-hidden="true" />
      <div className={`navbar ${compact ? "compact" : ""}`}>
        <nav className="top wrap" aria-label="Primary">
          <a className="brand" href="#top" aria-label={`${BRAND_NAME} home`}>
            <span className="brand-name">{BRAND_NAME}</span>
            <span className="brand-tick">{TOKEN_SYMBOL}</span>
          </a>
          <div className={`links ${open ? "open" : ""}`} id="nav-links">
            {LINKS.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setOpen(false)}>
                {label}
              </a>
            ))}
          </div>
          <div className="cta">
            <button type="button" className="btn nav-toggle" aria-expanded={open} aria-controls="nav-links" onClick={() => setOpen((v) => !v)}>
              Menu
            </button>
            <ConnectButton />
          </div>
        </nav>
      </div>
    </>
  );
}
