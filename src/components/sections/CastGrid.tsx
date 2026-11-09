"use client";
/** The Desk gallery (v2 UI 2026-11-10, fademan-v2.html lines 3515-3679 + 4636-4662): ten character cards, each with
 *  its v2 idle animation, and a 3D tilt that follows the mouse (GSAP quickTo; fine pointer and motion allowed only). */
import { useEffect, useRef } from "react";
import { Mascot } from "@/components/mascot/Mascot";
import type { MascotAnim } from "@/components/mascot/Mascot2D";
import { CAST_ORDER, POSES } from "@/components/mascot/poses";
import { RevealGroup } from "@/components/ui/Reveal";
import { gsap, isTouchOnly, prefersReducedMotion } from "@/lib/client/gsap";
import { revealIndex } from "@/lib/motion";
import type { MascotPose } from "@/types/domain";

const ANIM: Record<MascotPose, MascotAnim> = {
  classic: "float",
  confident: "bob",
  analyst: "sway",
  crystal: "sway",
  hall: "float",
  paper: "jump",
  waiting: "rock",
  rules: "nudge",
  crab: "side",
  rooster: "swing",
};

export function CastGrid() {
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || prefersReducedMotion() || isTouchOnly()) return;
    const cards = Array.from(grid.querySelectorAll<HTMLElement>(".card"));
    const offs = cards.map((card) => {
      gsap.set(card, { transformPerspective: 900 });
      const ry = gsap.quickTo(card, "rotateY", { duration: 0.5, ease: "power2.out" });
      const rx = gsap.quickTo(card, "rotateX", { duration: 0.5, ease: "power2.out" });
      const move = (e: MouseEvent) => {
        const r = card.getBoundingClientRect();
        ry(((e.clientX - r.left) / r.width - 0.5) * 18);
        rx(-((e.clientY - r.top) / r.height - 0.5) * 18);
      };
      const leave = () => {
        ry(0);
        rx(0);
      };
      card.addEventListener("mousemove", move, { passive: true });
      card.addEventListener("mouseleave", leave);
      return () => {
        card.removeEventListener("mousemove", move);
        card.removeEventListener("mouseleave", leave);
      };
    });
    return () => {
      offs.forEach((off) => off());
      gsap.killTweensOf(cards);
      gsap.set(cards, { clearProps: "transform" });
    };
  }, []);

  return (
    <div ref={gridRef}>
      <RevealGroup className="cast" id="cast-grid">
        {CAST_ORDER.map((pose, i) => (
          <figure className="card" key={pose} data-reveal-item style={revealIndex(i)}>
            <div className="card-img">
              <Mascot pose={pose} alt={POSES[pose].alt} size="card" anim={ANIM[pose]} glint={pose === "crystal"} sparkle={pose === "hall"} />
            </div>
            <figcaption>
              <b>{POSES[pose].name}</b>
              <span>{POSES[pose].caption}</span>
            </figcaption>
          </figure>
        ))}
      </RevealGroup>
    </div>
  );
}
