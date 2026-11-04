/**
 * Shared call creation for the Call Desk and the pump.fun import (ARCHITECTURE §6.2 order, PRD F2/F6).
 * The client never supplies prices: mc_start/liq_start come from the price adapter here.
 */
import "server-only";
import { getEnv } from "@/lib/env";
import { ApiError } from "@/lib/http";
import { MSG } from "@/lib/messages";
import { getServiceClient } from "@/lib/supabase/server";
import { getMarketAtOrNow, getMarketCached } from "@/lib/price";
import { holdsMinimum } from "@/lib/solana";
import { CALL_WINDOW_HOURS, MAX_CALLS_PER_DAY, MIN_LIQUIDITY_USD, TOKEN_COOLDOWN_HOURS } from "@/lib/rules";
import { startOfUtcDay } from "@/lib/ranking";
import type { CallRow, TokenRuleRow } from "@/types/db";
import type { CallSource, Direction } from "@/types/domain";

export interface NewCallInput {
  address: string;
  mint: string;
  direction: Direction;
  confidence: number | null;
  thesis: string | null;
  source: CallSource;
  sourceRef: string | null;
  /** For desk calls: now. For callouts: the time the callout was posted. */
  createdAt: Date;
}

export interface CreatedCall {
  call: CallRow;
  excluded: boolean;
  callsLeftToday: number;
}

export async function getTokenRule(mint: string): Promise<TokenRuleRow | null> {
  const { data, error } = await getServiceClient().from("token_rules").select("*").eq("mint", mint).maybeSingle();
  if (error) throw new Error(`token_rules select: ${error.message}`);
  return (data as TokenRuleRow | null) ?? null;
}

export async function countCallsToday(address: string, at: Date): Promise<number> {
  const start = startOfUtcDay(at);
  const end = new Date(start.getTime() + 86_400_000);
  const { count, error } = await getServiceClient()
    .from("calls")
    .select("id", { count: "exact", head: true })
    .eq("address", address)
    .gte("created_at", start.toISOString())
    .lt("created_at", end.toISOString());
  if (error) throw new Error(`calls count: ${error.message}`);
  return count ?? 0;
}

export async function hasCallOnTokenWithin(address: string, mint: string, at: Date): Promise<boolean> {
  const since = new Date(at.getTime() - TOKEN_COOLDOWN_HOURS * 3_600_000);
  const { count, error } = await getServiceClient()
    .from("calls")
    .select("id", { count: "exact", head: true })
    .eq("address", address)
    .eq("mint", mint)
    .gt("created_at", since.toISOString())
    .lte("created_at", at.toISOString());
  if (error) throw new Error(`calls cooldown: ${error.message}`);
  return (count ?? 0) > 0;
}

/** Validation order per ARCHITECTURE §6.2 (steps 4-10). Throws ApiError with canonical messages. */
export async function createCall(input: NewCallInput): Promise<CreatedCall> {
  const env = getEnv();
  const rule = await getTokenRule(input.mint);
  const symbol = rule?.symbol ?? `${input.mint.slice(0, 4)}…${input.mint.slice(-4)}`;
  if (env.fadeMint && input.mint === env.fadeMint) throw new ApiError(400, "token_is_fade", MSG.token_is_fade);
  if (!rule || !rule.allowed) throw new ApiError(400, "token_not_open", MSG.token_not_open(symbol));
  if (rule.blocked) throw new ApiError(400, "token_blocked", MSG.token_excluded(symbol));

  const used = await countCallsToday(input.address, input.createdAt);
  if (used >= MAX_CALLS_PER_DAY) throw new ApiError(429, "daily_limit", MSG.daily_limit);
  if (await hasCallOnTokenWithin(input.address, input.mint, input.createdAt)) {
    throw new ApiError(409, "token_cooldown", MSG.token_cooldown(symbol));
  }
  if (!(await holdsMinimum(input.address))) throw new ApiError(403, "below_min_hold", MSG.below_min_hold);

  let market;
  try {
    market = input.source === "desk" ? await getMarketCached(input.mint) : await getMarketAtOrNow(input.mint, input.createdAt);
  } catch {
    throw new ApiError(502, "price_unavailable", MSG.price_unavailable);
  }
  if (market.mc === null || market.mc <= 0) throw new ApiError(502, "price_unavailable", MSG.price_unavailable);

  const { data, error } = await getServiceClient().rpc("insert_call", {
    p_address: input.address,
    p_mint: input.mint,
    p_symbol: rule.symbol,
    p_direction: input.direction,
    p_confidence: input.confidence,
    p_thesis: input.thesis,
    p_source: input.source,
    p_source_ref: input.sourceRef,
    p_created_at: input.createdAt.toISOString(),
    p_mc_start: market.mc,
    p_liq_start: market.liq,
    p_price_source: market.source,
    p_min_liquidity: MIN_LIQUIDITY_USD,
    p_max_per_day: MAX_CALLS_PER_DAY,
    p_cooldown_hours: TOKEN_COOLDOWN_HOURS,
    p_window_hours: CALL_WINDOW_HOURS,
  });
  if (error) {
    if (error.message.includes("daily_limit")) throw new ApiError(429, "daily_limit", MSG.daily_limit);
    if (error.message.includes("token_cooldown")) throw new ApiError(409, "token_cooldown", MSG.token_cooldown(symbol));
    if (error.code === "23505") throw new ApiError(409, "duplicate", MSG.co_already);
    throw new Error(`insert_call: ${error.message}`);
  }
  const call = data as CallRow;
  return { call, excluded: call.result === "excluded", callsLeftToday: Math.max(0, MAX_CALLS_PER_DAY - used - 1) };
}
