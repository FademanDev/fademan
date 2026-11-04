"use client";
/**
 * 2D fallback that still feels alive (DESIGN_SYSTEM.md §7.2, owner brief §4):
 * perspective rig that tilts toward the pointer (lerped) with an idle sway, fake thickness from stacked
 * darkened copies on translateZ, a gloss masked by the image silhouette, floating chips at different depths,
 * and a floor shadow. Everything stops off-screen and is fully static under prefers-reduced-motion.
 */
import Image from "next/image";
import { useEffect, useRef } from "react";
import { POSES, webpPath } from "@/components/mascot/poses";
import type { MascotPose } from "@/types/domain";

export type MascotSize = "hero" | "step" | "desk" | "head" | "verdict" | "card" | "news" | "empty";

export interface Mascot2DProps {
  pose: MascotPose;
  alt: string;
  size: MascotSize;
  /** Live rig on; false renders a plain image (non-3D sections, reduced motion). */
  live: boolean;
  /** Pointer-follow and hover only when the section is visible. */
  active: boolean;
  priority?: boolean;
  chips?: boolean;
  /** One-shot reaction (hover/click/context). */
  reactKey?: number;
  className?: string;
}

const LAYERS: Record<MascotSize, number> = { hero: 12, verdict: 8, step: 4, desk: 6, card: 4, head: 0, news: 0, empty: 4 };
const CHIPS = ["▲ UP", "▼ DOWN", "WRONG", "$FADE", "▼ WRONG", "▲ UP"];

export function Mascot2D({ pose, alt, size, live, active, priority, chips, reactKey, className }: Mascot2DProps) {
  const info = POSES[pose];
  const src = webpPath(pose);
  const rigRef = useRef<HTMLDivElement | null>(null);
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });
  const raf = useRef<number | null>(null);
  const layers = live ? LAYERS[size] : 0;

  // pointer tilt with lerp; only fine pointers, only while active
  useEffect(() => {
    const el = rigRef.current;
    if (!live || !active || !el || !window.matchMedia("(pointer: fine)").matches) return;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = (e.clientX - cx) / Math.max(r.width, 1);
      const dy = (e.clientY - cy) / Math.max(r.height, 1);
      const reach = 1.8; // how far around the mascot the pointer still matters
      target.current = { x: Math.max(-1, Math.min(1, dx / reach)), y: Math.max(-1, Math.min(1, dy / reach)) };
    };
    const onLeave = () => {
      target.current = { x: 0, y: 0 };
    };
    const tick = () => {
      current.current.x += (target.current.x - current.current.x) * 0.08;
      current.current.y += (target.current.y - current.current.y) * 0.08;
      el.style.setProperty("--tx", current.current.x.toFixed(4));
      el.style.setProperty("--ty", current.current.y.toFixed(4));
      raf.current = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    raf.current = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      if (raf.current) cancelAnimationFrame(raf.current);
      el.style.setProperty("--tx", "0");
      el.style.setProperty("--ty", "0");
    };
  }, [live, active]);

  // one-shot react pulse
  useEffect(() => {
    const el = rigRef.current;
    if (!el || !live || !reactKey) return;
    el.classList.remove("react");
    void el.offsetWidth; // restart animation
    el.classList.add("react");
    const id = window.setTimeout(() => el.classList.remove("react"), 450);
    return () => window.clearTimeout(id);
  }, [reactKey, live]);

  if (!live) {
    return (
      <Image src={src} alt={alt} width={info.width} height={info.height} priority={priority} className={className} sizes="(max-width: 900px) 360px, 470px" />
    );
  }

  return (
    <div ref={rigRef} className={`m2d m2d-${size} ${active ? "active" : ""} ${className ?? ""}`} data-pose={pose}>
      <div className="m2d-shadow" aria-hidden="true" />
      <div className="m2d-stack" style={{ aspectRatio: `${info.width} / ${info.height}` }}>
        {Array.from({ length: layers }, (_, i) => (
          <Image key={i} src={src} alt="" aria-hidden="true" width={info.width} height={info.height} className="m2d-layer" style={{ "--i": i, "--n": layers } as React.CSSProperties} sizes="(max-width: 900px) 360px, 470px" />
        ))}
        <Image src={src} alt={alt} width={info.width} height={info.height} priority={priority} className="m2d-top" sizes="(max-width: 900px) 360px, 470px" />
        <div className="m2d-shine" aria-hidden="true" style={{ WebkitMaskImage: `url(${src})`, maskImage: `url(${src})` }} />
      </div>
      {chips && (
        <div className="m2d-chips" aria-hidden="true">
          {CHIPS.map((c, i) => (
            <span key={i} className={`m2d-chip ${c.includes("UP") ? "up" : c.includes("DOWN") || c.includes("WRONG") ? "down" : "brass"}`} style={{ "--k": i } as React.CSSProperties}>
              {c}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
