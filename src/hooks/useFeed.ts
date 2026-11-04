"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { getAnonClient } from "@/lib/supabase/anon";
import { getPublicEnv } from "@/lib/public-env";
import { FEED_LIMIT } from "@/lib/rules";
import type { PublicCall } from "@/types/db";
import type { CallResult, Direction } from "@/types/domain";

export interface FeedItem {
  id: string;
  at: string;
  address: string;
  symbol: string;
  direction: Direction;
  result: CallResult;
  isNew: boolean;
}

export type FeedStatus = "loading" | "live" | "reconnecting" | "offline";

interface CallChange {
  id: string;
  address: string;
  symbol: string;
  direction: Direction;
  result: CallResult;
  created_at: string;
  settled_at: string | null;
}

const toItem = (c: PublicCall, isNew = false): FeedItem => ({
  id: c.id, at: c.settledAt ?? c.createdAt, address: c.address, symbol: c.symbol, direction: c.direction, result: c.result, isNew,
});

/** Initial 30 settled calls + Supabase Realtime on `calls` (ARCHITECTURE §6.7, USER_FLOWS §9). Blocked mints never arrive (RLS). */
export function useFeed(): { items: FeedItem[]; status: FeedStatus; reload: () => Promise<void> } {
  const [items, setItems] = useState<FeedItem[]>([]);
  // Realtime needs the public Supabase env; without it the feed is offline (inlined at build time, same on server and client).
  const [status, setStatus] = useState<FeedStatus>(() => (getPublicEnv().supabaseUrl && getPublicEnv().supabaseAnonKey ? "loading" : "offline"));
  const seen = useRef(new Set<string>());

  const reload = useCallback(
    () =>
      apiFetch<{ calls: PublicCall[] }>(`/api/calls?settled=1&limit=${FEED_LIMIT}`)
        .then(({ calls }) => {
          seen.current = new Set(calls.map((c) => `${c.id}:${c.result}`));
          setItems(calls.map((c) => toItem(c)));
        })
        .catch(() => setStatus("offline")),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const first = window.setTimeout(() => void reload(), 0);
    const client = getAnonClient();
    if (!client) return () => window.clearTimeout(first);
    const channel = client
      .channel("calls-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "calls" }, (payload) => {
        const row = payload.new as CallChange | null;
        if (!row || !row.id) return;
        // INSERT → OPEN item [ASUMSI]; UPDATE with a settled result → RIGHT/WRONG/VOID. excluded/disqualified not shown.
        if (row.result === "excluded" || row.result === "disqualified") return;
        const key = `${row.id}:${row.result}`;
        if (seen.current.has(key)) return;
        seen.current.add(key);
        const item: FeedItem = {
          id: row.id, at: row.settled_at ?? row.created_at, address: row.address, symbol: row.symbol, direction: row.direction, result: row.result, isNew: true,
        };
        setItems((prev) => [item, ...prev.filter((p) => p.id !== row.id || p.result !== row.result)].slice(0, FEED_LIMIT));
      })
      .subscribe((state) => {
        if (cancelled) return;
        if (state === "SUBSCRIBED") {
          setStatus("live");
          void reload();
        } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
          setStatus("reconnecting");
        } else if (state === "CLOSED") {
          setStatus("offline");
        }
      });
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      void client.removeChannel(channel);
    };
  }, [reload]);

  return { items, status, reload };
}
