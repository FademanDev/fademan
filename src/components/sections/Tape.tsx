"use client";
/** Ticker of recently settled calls (v2 UI 2026-11-10: `.st` RIGHT/WRONG stamps, 45s loop, pauses on hover).
 *  Real data only (GET /api/calls?settled=1); track duplicated for the loop; static under reduced motion.
 *  Empty line: the template's "…The desk opens at launch." only while NEXT_PUBLIC_FADE_TOKEN is empty (pre-launch);
 *  after launch the second sentence is dropped (owner 2026-12-18). */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { MSG } from "@/lib/messages";
import { getPublicEnv } from "@/lib/public-env";
import { FEED_LIMIT } from "@/lib/rules";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { PublicCall } from "@/types/db";

const EMPTY = "No calls settled yet.";

function Item({ c }: { c: PublicCall }) {
  const right = c.result === "right";
  return (
    <span>
      <b>{c.symbol}</b> {c.direction === "up" ? <span className="up">▲UP</span> : <span className="down">▼DOWN</span>} →{" "}
      <span className={`st ${right ? "up" : "down"}`}>{right ? "RIGHT" : "WRONG"}</span>
    </span>
  );
}

export function Tape() {
  const [items, setItems] = useState<PublicCall[] | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    apiFetch<{ calls: PublicCall[] }>(`/api/calls?settled=1&limit=${FEED_LIMIT}`)
      .then((r) => setItems(r.calls.filter((c) => c.result === "right" || c.result === "wrong")))
      .catch(() => setItems([]));
  }, []);

  const preLaunch = !getPublicEnv().fadeToken;
  const empty = preLaunch ? `${EMPTY} ${MSG.desk_closed}` : EMPTY;
  const list = items ?? [];
  const loop = !reduced && list.length > 0;

  return (
    <div className="tape" aria-label="Live call ticker">
      <div className={`tape-track ${loop ? "" : "static"}`}>
        {list.length === 0 ? <span>{items === null ? " " : empty}</span> : list.map((c) => <Item key={c.id + c.result} c={c} />)}
        {loop && (
          <span aria-hidden="true" style={{ display: "contents" }}>
            {list.map((c) => (
              <Item key={`dup-${c.id}${c.result}`} c={c} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
