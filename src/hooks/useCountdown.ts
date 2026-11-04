"use client";
import { useEffect, useState } from "react";
import { countdown, dayProgressOf } from "@/lib/client/time";

/** Ticks every second toward the next 00:00 UTC (USER_FLOWS §6). Returns `--:--:--` until mounted. */
export function useCountdown(): { text: string; progress: number } {
  const [state, setState] = useState({ text: "--:--:--", progress: 0 });
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setState({ text: countdown(now), progress: dayProgressOf(now) });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  return state;
}
