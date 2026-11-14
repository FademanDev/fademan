"use client";
/** Sticky site header (v2 UI 2026-11-10): ticker tape + blurred primary nav with the "Next drop" countdown chip and
 *  the wallet button. Below 900px the links collapse behind a Menu toggle (kept from the previous nav).
 *  2026-11-14 (owner): icon link to the official X account (`X_URL`) next to the wallet button, new tab. */
import { useState } from "react";
import { BRAND_NAME, TOKEN_SYMBOL, X_HANDLE, X_URL } from "@/lib/brand";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { Tape } from "@/components/sections/Tape";
import { BrandMark } from "@/components/ui/BrandMark";
import { useCountdown } from "@/hooks/useCountdown";

const LINKS = [
  ["#how", "How it works"],
  ["#desk", "Call Desk"],
  ["#score", "Wrong Score"],
  ["#hall", "Hall of Wrong"],
  ["#feed", "Feed"],
  ["#hold", "Why hold"],
  ["#cast", "The Desk"],
] as const;

export function Nav() {
  const [open, setOpen] = useState(false);
  const { text } = useCountdown();

  return (
    <header className="site">
      <Tape />
      <nav className="top" aria-label="Primary">
        <div className="wrap in">
          <a className="brand" href="#top" aria-label={`${BRAND_NAME} home`}>
            <BrandMark size="nav" />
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
          <div className="flex items-center gap-3">
            <a className="nav-x" href={X_URL} target="_blank" rel="noopener noreferrer" aria-label={`${BRAND_NAME} on X (${X_HANDLE})`} title={X_HANDLE}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
            <span className="nav-chip">
              <i className="dot" aria-hidden="true" />
              Next drop <b>{text}</b>
            </span>
            <button type="button" className="btn sm nav-toggle" aria-expanded={open} aria-controls="nav-links" onClick={() => setOpen((v) => !v)}>
              Menu
            </button>
            <ConnectButton className="btn sm" />
          </div>
        </div>
      </nav>
    </header>
  );
}
