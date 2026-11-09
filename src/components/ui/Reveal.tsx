"use client";
/**
 * Scroll reveal wrappers (DESIGN_SYSTEM §6 "Scroll motion", §7.3 rules 5-7). They only toggle data attributes;
 * every visual lives in src/app/motion.css and applies solely under html[data-motion="on"], so content is fully
 * visible without JS, under reduced motion, or if hydration never arrives.
 */
import { createElement, type CSSProperties, type ReactNode } from "react";
import { useInView } from "@/hooks/useInView";

type Tag = "div" | "section" | "article" | "ul" | "ol" | "tbody" | "figure" | "footer" | "p";

interface BaseProps {
  as?: Tag;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  /** Reveal once (default) or every time the element enters. */
  once?: boolean;
  rootMargin?: string;
  id?: string;
  "aria-label"?: string;
}

interface RevealProps extends BaseProps {
  /** Stagger slot → `--i`. */
  index?: number;
  delayMs?: number;
  /** Blur-to-focus on top of fade + rise; text only, never on cards or canvases. */
  blur?: boolean;
}

interface RevealGroupProps extends BaseProps {
  /** Per-item stagger in ms (default `--motion-stagger`). Children carry `data-reveal-item` + `--i`. */
  stagger?: number;
  variant?: "rise" | "fan";
  /** Blur-to-focus for every item; text-only groups. */
  blur?: boolean;
}

const DEFAULT_MARGIN = "0px 0px -12% 0px"; // ≈ v2 ScrollTrigger start "top 88%"

export function Reveal({ as = "div", className, style, children, once = true, rootMargin = DEFAULT_MARGIN, index, delayMs, blur, id, "aria-label": ariaLabel }: RevealProps) {
  const { ref, inView } = useInView<HTMLElement>(rootMargin, once);
  const vars: Record<string, string | number> = {};
  if (index !== undefined) vars["--i"] = index;
  if (delayMs !== undefined) vars["--reveal-delay"] = `${delayMs}ms`;
  return createElement(
    as,
    {
      ref,
      id,
      "aria-label": ariaLabel,
      className,
      style: { ...vars, ...style } as CSSProperties,
      "data-reveal": "",
      ...(blur ? { "data-blur": "" } : {}),
      ...(inView ? { "data-reveal-in": "" } : {}),
    },
    children,
  );
}

export function RevealGroup({ as = "div", className, style, children, once = true, rootMargin = DEFAULT_MARGIN, stagger, variant = "rise", blur, id, "aria-label": ariaLabel }: RevealGroupProps) {
  const { ref, inView } = useInView<HTMLElement>(rootMargin, once);
  const vars: Record<string, string> = {};
  if (stagger !== undefined) vars["--motion-stagger"] = `${stagger}ms`;
  return createElement(
    as,
    {
      ref,
      id,
      "aria-label": ariaLabel,
      className,
      style: { ...vars, ...style } as CSSProperties,
      "data-reveal-group": "",
      "data-variant": variant,
      ...(blur ? { "data-blur": "" } : {}),
      ...(inView ? { "data-reveal-in": "" } : {}),
    },
    children,
  );
}
