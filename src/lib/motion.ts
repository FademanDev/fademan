/** Pure helpers for scroll motion markup; safe in server and client components. */
import type { CSSProperties } from "react";

/** `style={{ "--i": i }}` for `data-reveal-item` children (stagger slot read by src/app/motion.css). */
export function revealIndex(i: number): CSSProperties {
  return { "--i": i } as CSSProperties;
}
