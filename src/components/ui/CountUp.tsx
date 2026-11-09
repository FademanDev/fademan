"use client";
import { createElement } from "react";
import { useCountUp } from "@/hooks/useCountUp";

interface Props {
  /** Final value; `null` renders `placeholder` (loading / empty). */
  value: number | null;
  format: (n: number) => string;
  placeholder?: string;
  decimals?: number;
  /** Count only once in view (from `useInView`). */
  active: boolean;
  as?: "b" | "span" | "strong";
  className?: string;
  /** Fixed duration (v2 stats bar: 1800 ms); default scales with the size of the change. */
  durationMs?: number;
}

/**
 * Number that counts up when it enters the viewport. The animated text is `aria-hidden`; the exact final value sits
 * in a visually hidden twin so `aria-live` regions announce only the result (DESIGN_SYSTEM §6 "count-up").
 */
export function CountUp({ value, format, placeholder = "—", decimals = 0, active, as = "b", className, durationMs }: Props) {
  const shown = useCountUp(value, { active, decimals, durationMs });
  const finalText = value === null ? placeholder : format(value);
  const visible = shown === null ? placeholder : format(shown);
  return (
    <>
      {createElement(as, { className, "aria-hidden": true }, visible)}
      <span className="visually-hidden">{finalText}</span>
    </>
  );
}
