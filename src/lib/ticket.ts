/**
 * Call ticket text, format verbatim from the template (DESIGN_SYSTEM.md §3.6, index.html lines 627-636),
 * plus the post-save lines MC AT CALL / SETTLES [ASUMSI]. Pure; rendered inside <pre>.
 */
import type { CallResult, Direction } from "@/types/domain";

export interface TicketInput {
  symbol: string;
  direction: Direction;
  confidence: number | null;
  thesis: string | null;
  result: CallResult;
  /** USD market cap at call, present once saved. */
  mcStart?: number | null;
  /** ISO-8601 UTC, present once saved. */
  settlesAt?: string | null;
}

export function formatMc(usd: number): string {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
  if (usd >= 1e3) return `$${(usd / 1e3).toFixed(1)}K`;
  return `$${usd.toFixed(0)}`;
}

export function formatSettlesAt(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

export function buildTicket(t: TicketInput): string {
  const call = t.direction === "up" ? "▲ UP" : "▼ DOWN";
  const says = t.direction === "up" ? "▼ DOWN" : "▲ UP";
  const lines = [
    "FADEMAN CALL TICKET",
    "-------------------",
    `TOKEN ...... ${t.symbol}`,
    `CALL ....... ${call}`,
    `CONFIDENCE . ${t.confidence === null ? "—" : `${t.confidence}%`}`,
    "WINDOW ..... 24h",
    `THESIS ..... ${t.thesis && t.thesis.trim() ? t.thesis.trim() : "—"}`,
  ];
  if (t.mcStart !== undefined && t.mcStart !== null) lines.push(`MC AT CALL . ${formatMc(t.mcStart)}`);
  if (t.settlesAt) lines.push(`SETTLES .... ${formatSettlesAt(t.settlesAt)}`);
  lines.push(`STATUS ..... ${t.result.toUpperCase()}`, "", `FADEMAN SAYS: ${says}`);
  return lines.join("\n");
}
