/**
 * Pure count-up maths for numbers that animate into view (DESIGN_SYSTEM §6 "Scroll motion"). No DOM, no timers.
 * The hook `useCountUp` drives these with requestAnimationFrame; the displayed final value is always `to` exactly.
 */

/** Cubic ease-out clamped to [0, 1]. */
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 3;
}

export interface CountUpInput {
  from: number;
  to: number;
  /** Milliseconds since the animation started. */
  elapsed: number;
  /** Total duration in milliseconds; `<= 0` jumps straight to `to`. */
  duration: number;
  ease?: (t: number) => number;
}

/** Value at `elapsed`: exactly `from` at or before the start, exactly `to` once the duration has passed. */
export function countUpValue({ from, to, elapsed, duration, ease = easeOutCubic }: CountUpInput): number {
  if (duration <= 0 || elapsed >= duration) return to;
  if (elapsed <= 0) return from;
  return from + (to - from) * ease(elapsed / duration);
}

/** 0 when nothing changes; otherwise 600 + 80·log10(1 + |Δ|) ms clamped to [min, max] [USULAN]. Symmetric in from/to. */
export function countUpDuration(from: number, to: number, bounds: { min: number; max: number } = { min: 600, max: 1200 }): number {
  const delta = Math.abs(to - from);
  if (delta === 0) return 0;
  const raw = 600 + 80 * Math.log10(1 + delta);
  return Math.min(bounds.max, Math.max(bounds.min, raw));
}

/** Rounds to `decimals` places so intermediate frames never show more digits than the final value. */
export function quantize(value: number, decimals: number): number {
  const f = 10 ** Math.max(0, Math.floor(decimals));
  return Math.round(value * f) / f;
}
