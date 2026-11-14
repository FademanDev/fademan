/**
 * Import decisions for outside calls. Pure, unit-tested.
 *
 * Rules (owner decision K2, 2026-11-09: follow the "Dicek di" column of the original brief):
 * - checked at import: linked wallet, posted after the link, one call per token per window and the daily limit
 *   (enforced atomically by insert_call), minimum liquidity (insert_call → `excluded`), blocklist, $FADE itself refused,
 *   minimum hold (also re-checked at settle → `disqualified`), and for buys MIN_BUY_USD (anti-farming);
 * - NOT checked at import: `token_rules.allowed` (submit-only per the brief).
 * Plus [ASUMSI]: candidates older than IMPORT_MAX_LAG_MIN are skipped because mc_start is read at import time.
 */
import { IMPORT_MAX_LAG_MIN, MIN_BUY_USD } from "@/lib/rules";
import { isEvmAddress } from "@/lib/auth/address";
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
  | "no_price"
  | "below_min_buy";

/** Allowed clock skew between the source and us before a candidate counts as "from the future". [ASUMSI] */
export const FUTURE_SKEW_MS = 5 * 60_000;

export interface PrecheckContext {
  /** Wallet's link time (wallets.onchain_linked_at); null = not linked. */
  linkedAt: Date | null;
  now: Date;
  /** $FADE token address (lowercase); null pre-launch. */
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

/** USD value of a buy, or null when it cannot be valued. Pure. */
export function buyValueUsd(amount: number | null | undefined, market: Market | null): number | null {
  if (amount === null || amount === undefined || !(amount > 0)) return null;
  const price = market?.priceUsd ?? null;
  return price !== null && price > 0 ? amount * price : null;
}

/** Checks that need the wallet balance and the market, then the row to insert (direction UP, no confidence, no thesis). */
export function finalizeImport(
  c: ExternalCallout,
  input: { holds: boolean; market: Market | null; now: Date; minBuyUsd?: number },
): FinalDecision {
  if (!input.holds) return { kind: "skip", reason: "below_hold" };
  const m = input.market;
  if (m === null || m.mc === null || !(m.mc > 0)) return { kind: "skip", reason: "no_price" };
  if (c.amount !== undefined && c.amount !== null) {
    const usd = buyValueUsd(c.amount, m);
    if (usd === null) return { kind: "skip", reason: "no_price" };
    if (usd < (input.minBuyUsd ?? MIN_BUY_USD)) return { kind: "skip", reason: "below_min_buy" };
  }
  const symbol = (m.symbol ?? c.symbolHint ?? "").trim().slice(0, 16) || "?";
  return {
    kind: "insert",
    row: {
      address: c.wallet,
      mint: c.token,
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

/** Drops malformed candidates and duplicate refs; wallet and token come out LOWERCASE (the form stored in the database). Pure. */
export function normalizeCallouts(list: readonly ExternalCallout[]): ExternalCallout[] {
  const seen = new Set<string>();
  const out: ExternalCallout[] = [];
  for (const c of list) {
    const wallet = c.wallet.trim().toLowerCase();
    const token = c.token.trim().toLowerCase();
    if (!c.ref || c.ref.length > 160 || seen.has(c.ref) || !isEvmAddress(wallet) || !isEvmAddress(token) || Number.isNaN(c.postedAt.getTime())) continue;
    seen.add(c.ref);
    out.push({ ...c, wallet, token });
  }
  return out;
}
