import { countdown as fmtCountdown } from "@/lib/format";
import { dayProgress, nextDistributionAt } from "@/lib/ranking";

export const countdown = (now: Date): string => fmtCountdown(nextDistributionAt(now), now);
export const dayProgressOf = (now: Date): number => dayProgress(now);
