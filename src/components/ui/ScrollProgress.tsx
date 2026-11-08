"use client";
/** 2px brass-hi page progress line (DESIGN_SYSTEM §6). CSS scroll timeline when supported, framer `useScroll` otherwise, nothing under reduced motion. */
import { useSyncExternalStore } from "react";
import { motion, useScroll } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const noSubscribe = () => () => {};
const supportsScrollTimeline = () => typeof CSS !== "undefined" && CSS.supports("animation-timeline: scroll()");

export function ScrollProgress() {
  const reduced = useReducedMotion();
  // server + hydration assume CSS support (static markup); the client snapshot switches to the JS path if needed
  const cssTimeline = useSyncExternalStore(noSubscribe, supportsScrollTimeline, () => true);
  const { scrollYProgress } = useScroll();

  if (reduced) return null;
  if (!cssTimeline) return <motion.div className="progress progress-js" aria-hidden="true" style={{ scaleX: scrollYProgress }} />;
  return <div className="progress" aria-hidden="true" />;
}
