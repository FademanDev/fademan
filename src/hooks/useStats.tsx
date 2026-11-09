"use client";
/** Shared /api/stats poll (60 s [ASUMSI]) for Hall of Wrong and Fade Feed. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/client/api";

export interface Stats {
  pool: number;
  settledToday: number;
  lastPayout: { day: string; paidAt: string | null; wallets: number; dryRun: boolean } | null;
  crowdAccuracy24h: number | null;
  mostFadedToday: { symbol: string; wrongRate: number; settled: number } | null;
  nextDistributionAt: string;
  serverTime: string;
  payoutMode: "dry_run" | "testnet" | "mainnet";
  /** Outside call import is on but failing or stale. */
  calloutsDegraded?: boolean;
  /** Fast test rules active (TEST_RULES=1, dry_run only). */
  testRules?: boolean;
  rules?: { callWindowHours: number; minSettledToday: number; minLiquidityUsd: number };
}

interface StatsState {
  stats: Stats | null;
  error: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
}

const Ctx = createContext<StatsState | null>(null);

export function StatsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ stats: Stats | null; error: boolean; loading: boolean }>({ stats: null, error: false, loading: true });

  const refresh = useCallback(
    () =>
      apiFetch<Stats>("/api/stats")
        .then((stats) => setState({ stats, error: false, loading: false }))
        .catch(() => setState((s) => ({ stats: s.stats, error: true, loading: false }))),
    [],
  );

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const id = window.setInterval(() => void refresh(), 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStats(): StatsState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStats must be used inside StatsProvider");
  return v;
}
