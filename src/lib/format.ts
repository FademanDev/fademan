/** Display formatting shared by server and client. Pure. */

import { EVM_ADDRESS_RE, toChecksum } from "@/lib/auth/address";

/** `0xd8dA…6045`: EIP-55 checksum, 6 + 4 (the template's 4…4 base58 form became 6…4 with 0x addresses). Non-addresses pass through. */
export function shortAddress(address: string): string {
  if (!EVM_ADDRESS_RE.test(address)) return address;
  const c = toChecksum(address);
  return `${c.slice(0, 6)}…${c.slice(-4)}`;
}

export const fmtNum = (n: number): string => n.toLocaleString("en-US");
export const fmtPct = (fraction: number, digits = 1): string => `${(fraction * 100).toFixed(digits)}%`;
export const fmtChange = (fraction: number): string => `${fraction >= 0 ? "+" : ""}${(fraction * 100).toFixed(1)}%`;

/** `HH:MM:SS` UTC. */
export function utcClock(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `5 Nov · 00:41 UTC` (template line 675 style). */
export function utcDayTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** `4 Nov 2026 · 13:05 UTC`. */
export function utcDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** `26h ago` / `3m ago`. */
export function agoShort(from: Date, now: Date = new Date()): string {
  const ms = Math.max(0, now.getTime() - from.getTime());
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return `${h}h ago`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m ago`;
}

/** `Settles in 14h` / `Settling…` once expired. */
export function settlesIn(expiresAt: Date, now: Date = new Date()): string {
  const ms = expiresAt.getTime() - now.getTime();
  if (ms <= 0) return "Settling…";
  const h = Math.ceil(ms / 3_600_000);
  return h >= 1 ? `Settles in ${h}h` : `Settles in ${Math.max(1, Math.ceil(ms / 60_000))}m`;
}

/** Countdown `HH:MM:SS` to a target. */
export function countdown(target: Date, now: Date): string {
  let s = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}:${p(m)}:${p(s)}`;
}

export function formatMcShort(usd: number): string {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
  if (usd >= 1e3) return `$${(usd / 1e3).toFixed(1)}K`;
  return `$${usd.toFixed(0)}`;
}
