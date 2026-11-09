"use client";
/**
 * Calls of one wallet, opened from a Hall of Wrong row (owner/Bimo 2026-11-09: "like Axiom callouts, with the worst 10").
 * Reads GET /api/calls?address= (public data the table already exposes). Pure presentation.
 */
import { useEffect, useState } from "react";
import { ResultPill, Skeleton } from "@/components/ui/Pill";
import { apiFetch } from "@/lib/client/api";
import { agoShort, formatMcShort, settlesIn } from "@/lib/format";
import type { PublicCall } from "@/types/db";
import type { CallSource } from "@/types/domain";

const SOURCE_LABEL: Record<CallSource, string> = { desk: "Desk", pumpfun: "pump.fun", onchain: "Buy" };

export function WalletCalls({ address }: { address: string }) {
  const [calls, setCalls] = useState<PublicCall[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch<{ calls: PublicCall[] }>(`/api/calls?address=${encodeURIComponent(address)}&limit=20`)
      .then((r) => alive && setCalls(r.calls))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [address]);

  if (error) return <p className="dim wallet-calls-note">Fademan couldn&apos;t read these calls. Try again shortly.</p>;
  if (calls === null) return <Skeleton rows={3} />;
  if (calls.length === 0) return <p className="dim wallet-calls-note">No calls yet.</p>;
  return (
    <table className="wallet-calls">
      <thead>
        <tr><th>Token</th><th>Call</th><th>Source</th><th>Called</th><th>MC at call</th><th>MC at T+24h</th><th>Change</th><th>Result</th></tr>
      </thead>
      <tbody>
        {calls.map((c) => (
          <tr key={c.id}>
            <td>${c.symbol}</td>
            <td className={c.direction === "up" ? "up" : "down"}>{c.direction === "up" ? "▲ UP" : "▼ DOWN"}</td>
            <td>{SOURCE_LABEL[c.source]}</td>
            <td>{agoShort(new Date(c.sourceCreatedAt ?? c.createdAt))}</td>
            <td>{formatMcShort(c.mcStart)}</td>
            <td>{c.result === "excluded" ? "Below min. liquidity" : c.mcEnd !== null ? formatMcShort(c.mcEnd) : c.result === "open" ? settlesIn(new Date(c.expiresAt)) : "—"}</td>
            <td>{c.changePct !== null ? <span className={c.changePct >= 0 ? "up" : "down"}>{`${c.changePct >= 0 ? "+" : ""}${(c.changePct * 100).toFixed(1)}%`}</span> : "—"}</td>
            <td><ResultPill result={c.result} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
