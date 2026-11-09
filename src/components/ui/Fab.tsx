"use client";
/** Floating "Log a call" pill (v2 UI 2026-11-10, fademan-v2.html lines 3743-3746 + 4664-4689): appears once the
 *  hero has scrolled past and hides while the Call Desk itself is on screen. */
import { useEffect, useState } from "react";
import { useCountdown } from "@/hooks/useCountdown";

export function Fab() {
  const [show, setShow] = useState(false);
  const { text } = useCountdown();

  useEffect(() => {
    let ticking = false;
    const update = () => {
      ticking = false;
      const hero = document.querySelector<HTMLElement>(".hero");
      const desk = document.getElementById("desk");
      if (!hero || !desk) return;
      const past = window.scrollY > hero.offsetTop + hero.offsetHeight;
      const r = desk.getBoundingClientRect();
      const onDesk = r.top < window.innerHeight * 0.6 && r.bottom > window.innerHeight * 0.4;
      setShow(past && !onDesk);
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <a id="fab" className={show ? "show" : undefined} href="#desk" aria-label="Log a call" tabIndex={show ? undefined : -1} aria-hidden={show ? undefined : true}>
      <span>
        Next drop in <b>{text}</b>
      </span>
      <span className="btn red sm">▼ Log a call</span>
    </a>
  );
}
