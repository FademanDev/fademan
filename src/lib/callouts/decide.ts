/**
 * Import decisions for outside callouts. Pure, unit-tested.
 *
 * Rules (owner decision K2, 2026-11-09: follow the "Dicek di" column of the original brief):
 * - checked at import: linked wallet, callout posted after the link, one call per token per 24h and the daily limit
 *   (enforced atomically by insert_call), minimum liquidity (insert_call → `excluded`), blocklist, $FADE itself refused,
 *   minimum hold (also re-checked at settle → `disqualified`);
 * - NOT checked at import: `token_rules.allowed` (submit-only per the brief).
 * Plus [ASUMSI]: callouts older than IMPORT_MAX_LAG_MIN are skipped because mc_start is read at import time.
 */
import { IMPORT_MAX_LAG_MIN } from "@/lib/rules";
import type { Market } from "@/lib/price/types";
import type { ExternalCallout } from "@/lib/callouts/types";

export type SkipReason =
  | "unlinked"
  | "before_link"
  | "stale"
  | "future"
  | "fade_token"
  | "blocked"
  | "below_hold"
  | "no_price";

/** Allowed clock skew between the source and us before a callout counts as "from the future". [ASUMSI] */
export const FUTURE_SKEW_MS = 5 * 60_000;

export interface PrecheckContext {
  /** Wallet's link time (wallets.axiom_linked_at); null = not linked. */
  linkedAt: Date | null;
  now: Date;
  /** $FADE contract, lowercase; null pre-launch. */
  fadeToken: string | null;
  /** token_rules row for the token, if any. Only `blocked` matters for imports. */
  rule: { blocked: boolean } | null;
  maxLagMin?: number;
}

/** Cheap checks that need no network. Returns the first reason to skip, or null. */
export function precheckCallout(c: ExternalCallout, ctx: PrecheckContext): SkipReason | null {
  if (ctx.linkedAt === null) return "unlinked";
  if (c.postedAt.getTime() < ctx.linkedAt.getTime()) return "before_link";
  if (c.postedAt.getTime() > ctx.now.getTime() + FUTURE_SKEW_MS) return "future";
  if (ctx.now.getTime() - c.postedAt.getTime() > (ctx.maxLagMin ?? IMPORT_MAX_LAG_MIN) * 60_000) return "stale";
  if (ctx.fadeToken !== null && c.token.toLowerCase() === ctx.fadeToken.toLowerCase()) return "fade_token";
  if (ctx.rule?.blocked) return "blocked";
  return null;
}

export interface ImportRow {
  address: string;
  mint: string;
  symbol: string;
  mcStart: number;
  liqStart: number;
  priceSource: string;
  createdAt: Date;
  sourceCreatedAt: Date;
  sourceRef: string;
}

export type FinalDecision = { kind: "insert"; row: ImportRow } | { kind: "skip"; reason: SkipReason };

/** Checks that need the wallet balance and the market, then the row to insert (direction UP, no confidence, no thesis). */
export function finalizeImport(c: ExternalCallout, input: { holds: boolean; market: Market | null; now: Date }): FinalDecision {
  if (!input.holds) return { kind: "skip", reason: "below_hold" };
  const m = input.market;
  if (m === null || m.mc === null || !(m.mc > 0)) return { kind: "skip", reason: "no_price" };
  const symbol = (m.symbol ?? c.symbolHint ?? "").trim().slice(0, 32) || "?";
  return {
    kind: "insert",
    row: {
      address: c.wallet.toLowerCase(),
      mint: c.token.toLowerCase(),
      symbol,
      mcStart: m.mc,
      liqStart: m.liq,
      priceSource: m.source,
      createdAt: input.now,
      sourceCreatedAt: c.postedAt,
      sourceRef: c.ref,
    },
  };
}

const ADDR_RE = /^0x[0-9a-f]{40}$/;

/** Drops malformed callouts and duplicate refs, normalises case. Pure. */
export function normalizeCallouts(list: readonly ExternalCallout[]): ExternalCallout[] {
  const seen = new Set<string>();
  const out: ExternalCallout[] = [];
  for (const c of list) {
    const wallet = c.wallet.toLowerCase();
    const token = c.token.toLowerCase();
    if (!c.ref || seen.has(c.ref) || !ADDR_RE.test(wallet) || !ADDR_RE.test(token) || Number.isNaN(c.postedAt.getTime())) continue;
    seen.add(c.ref);
    out.push({ ...c, wallet, token });
  }
  return out;
}
