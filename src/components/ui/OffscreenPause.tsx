"use client";
/** Pauses CSS animations that are off-screen (v2 UI 2026-11-10, fademan-v2.html lines 3803-3815): toggles `.is-off`
 *  (animation-play-state: paused, fademan.css) on animated elements, including ones React renders later. */
import { useEffect } from "react";

const SELECTOR = '[class*="anim-"],.glint,.marq,.mascot-stage,.sticker,.dot';

export function OffscreenPause() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("is-off", !e.isIntersecting)), { rootMargin: "120px 0px" });
    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll(SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
      });
    };
    scan();
    let queued = 0;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = window.setTimeout(() => {
        queued = 0;
        scan();
      }, 250);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      window.clearTimeout(queued);
    };
  }, []);
  return null;
}
