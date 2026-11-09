"use client";
/**
 * 2D mascot (v2 UI, owner request 2026-11-10, fademan-v2.html): a plain WebP carrying one of v2's CSS idle animations
 * (`.anim-bob|rock|jump|sway|nudge|side|swing|float`, defined in src/app/fademan.css). The animation is CSS only, is
 * paused off-screen by <OffscreenPause/> and stops under prefers-reduced-motion (globals.css kill-switch).
 */
import Image from "next/image";
import { POSES, webpPath } from "@/components/mascot/poses";
import type { MascotPose } from "@/types/domain";

export type MascotSize = "hero" | "step" | "desk" | "head" | "verdict" | "card" | "news" | "empty" | "pod" | "trust" | "loader";
export type MascotAnim = "bob" | "rock" | "jump" | "sway" | "nudge" | "side" | "swing" | "float";

export interface Mascot2DProps {
  pose: MascotPose;
  alt: string;
  size: MascotSize;
  anim?: MascotAnim;
  priority?: boolean;
  /** DOM id on the <img> (the loader measures `#hero-mascot` for its landing flight). */
  id?: string;
  className?: string;
}

/** `sizes` hint per slot so next/image picks a sensible width. */
const SIZES: Record<MascotSize, string> = {
  hero: "(max-width: 1000px) 380px, 520px",
  step: "(max-width: 900px) 260px, 320px",
  desk: "230px",
  head: "96px",
  verdict: "190px",
  card: "(max-width: 620px) 50vw, 240px",
  news: "240px",
  empty: "140px",
  pod: "150px",
  trust: "(max-width: 900px) 280px, 420px",
  loader: "150px",
};

export function Mascot2D({ pose, alt, size, anim, priority, id, className }: Mascot2DProps) {
  const info = POSES[pose];
  const cls = [anim ? `anim-${anim}` : "", className ?? ""].filter(Boolean).join(" ") || undefined;
  return (
    <Image
      id={id}
      src={webpPath(pose)}
      alt={alt}
      width={info.width}
      height={info.height}
      priority={priority}
      loading={priority ? undefined : "lazy"}
      className={cls}
      sizes={SIZES[size]}
    />
  );
}
