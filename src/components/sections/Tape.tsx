"use client";
/** Sticky ticker of recently settled calls (DESIGN_SYSTEM §3.4). Track is duplicated for the 70s loop; static under reduced motion. */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { FEED_LIMIT } from "@/lib/rules";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { PublicCall } from "@/types/db";

const EMPTY = "No calls settled yet. The desk opens at launch.";

export function Tape() {
  const [items, setItems] = useState<PublicCall[] | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    apiFetch<{ calls: PublicCall[] }>(`/api/calls?settled=1&limit=${FEED_LIMIT}`)
      .then((r) => setItems(r.calls.filter((c) => c.result === "right" || c.result === "wrong")))
      .catch(() => setItems([]));
  }, []);

  const list = items ?? [];
  const content = list.map((c) => (
    <span key={c.id + c.result}>
      <b>{c.symbol}</b> {c.direction === "up" ? "▲UP" : "▼DOWN"} → {c.result.toUpperCase()}
    </span>
  ));
  const loop = !reduced && list.length > 0;

  return (
    <div className="tape" aria-label="Live call ticker">
      <div className={`tape-track ${loop ? "" : "static"}`}>
        {list.length === 0 ? <span>{items === null ? "" : EMPTY}</span> : content}
        {loop && content.map((el, i) => <span key={`dup-${i}`} aria-hidden="true">{el.props.children}</span>)}
      </div>
    </div>
  );
}
