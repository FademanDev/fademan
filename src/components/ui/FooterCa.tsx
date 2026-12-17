"use client";
/**
 * Footer CA row (owner 2026-12-18): label `CA`, the full EIP-55 address on one line, and a COPY button. Display only;
 * the desk gate is unchanged.
 */
import { useRef, useState } from "react";

export function FooterCa({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLElement | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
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

  return (
    <span className="foot-ca">
      <span className="k">CA</span>
      <code ref={codeRef}>{address}</code>
      <button type="button" onClick={() => void copy()} aria-live="polite">
        {copied ? "COPIED" : "COPY"}
      </button>
    </span>
  );
}
