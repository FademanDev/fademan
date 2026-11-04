"use client";
import { useState } from "react";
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

export function Nav() {
  const [open, setOpen] = useState(false);
  return (
    <nav className="top" aria-label="Primary">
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
  );
}
