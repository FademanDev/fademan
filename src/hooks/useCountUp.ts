"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { countUpDuration, countUpValue, quantize } from "@/lib/count-up";

export interface CountUpOptions {
  /** Start only once the element is in view; before that the hook returns `null`. */
  active: boolean;
  decimals?: number;
  durationMs?: number;
}

/**
 * Animates a number towards `target` with requestAnimationFrame. Returns the value to display, or `null` when
 * there is nothing to show yet (target null / not yet active). The last frame returns `target` exactly.
 * A new target restarts from the value currently on screen. Reduced motion → `target` immediately.
 */
export function useCountUp(target: number | null, { active, decimals = 0, durationMs }: CountUpOptions): number | null {
  const reduced = useReducedMotion();
  const [frame, setFrame] = useState<number | null>(null);
  const shownRef = useRef<number | null>(null);
  const hasTarget = target !== null && Number.isFinite(target);

  useEffect(() => {
    if (!hasTarget || target === null) {
      shownRef.current = null;
      return;
    }
    if (reduced) {
      shownRef.current = target;
      return;
    }
    if (!active) return;
    const from = shownRef.current ?? 0;
    const duration = durationMs ?? countUpDuration(from, target);
    let start: number | null = null;
    let raf = 0;
    const tick = (now: number) => {
      if (start === null) start = now;
      const elapsed = now - start;
      const done = elapsed >= duration;
      const v = done ? target : quantize(countUpValue({ from, to: target, elapsed, duration }), decimals);
      shownRef.current = v;
      setFrame(v);
      if (!done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, hasTarget, active, reduced, decimals, durationMs]);

  if (!hasTarget) return null;
  if (reduced) return target;
  return frame; // null until the first animated frame (not yet in view)
}
