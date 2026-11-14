/**
 * Call creation for the Call Desk (ARCHITECTURE §6.2 order, PRD F2). Outside calls (F6) go through src/lib/callouts/import.ts.
 * The client never supplies prices: mc_start/liq_start come from the price adapter here.
 */
import "server-only";
import { deskClosed, getEnv } from "@/lib/env";
import { ApiError } from "@/lib/http";
import { MSG } from "@/lib/messages";
import { getServiceClient } from "@/lib/supabase/server";
import { getMarketCached } from "@/lib/price";
import { holdsMinimum } from "@/lib/chain";
import { MAX_CALLS_PER_DAY, effectiveRules } from "@/lib/rules";
import { startOfUtcDay } from "@/lib/ranking";
import type { CallRow, TokenRuleRow } from "@/types/db";
import type { Direction } from "@/types/domain";
import { shortAddress } from "@/lib/format";

export interface NewCallInput {
  address: string;
  mint: string;
  direction: Direction;
  confidence: number | null;
  thesis: string | null;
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

export async function hasCallOnTokenWithin(address: string, mint: string, at: Date, cooldownHours: number): Promise<boolean> {
  const since = new Date(at.getTime() - cooldownHours * 3_600_000);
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
  const rules = effectiveRules(env.testRules);
  // Step 0 (pre-launch, 2026-11-08): no $FADE token on a real chain → the desk is closed for everyone.
  if (deskClosed(env)) throw new ApiError(403, "desk_closed", MSG.desk_closed);
  const rule = await getTokenRule(input.mint);
  const symbol = rule?.symbol ?? shortAddress(input.mint);
  if (env.fadeToken && input.mint.toLowerCase() === env.fadeToken) throw new ApiError(400, "token_is_fade", MSG.token_is_fade);
  if (!rule || !rule.allowed) throw new ApiError(400, "token_not_open", MSG.token_not_open(symbol));
  if (rule.blocked) throw new ApiError(400, "token_blocked", MSG.token_excluded(symbol));

  const used = await countCallsToday(input.address, input.createdAt);
  if (used >= MAX_CALLS_PER_DAY) throw new ApiError(429, "daily_limit", MSG.daily_limit);
  if (await hasCallOnTokenWithin(input.address, input.mint, input.createdAt, rules.tokenCooldownHours)) {
    throw new ApiError(409, "token_cooldown", MSG.token_cooldown(symbol));
  }
  if (!(await holdsMinimum(input.address))) throw new ApiError(403, "below_min_hold", MSG.below_min_hold);

  let market;
  try {
    market = await getMarketCached(input.mint);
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
    p_source: "desk",
    p_source_ref: null,
    p_created_at: input.createdAt.toISOString(),
    p_mc_start: market.mc,
    p_liq_start: market.liq,
    p_price_source: market.source,
    p_min_liquidity: rules.minLiquidityUsd,
    p_max_per_day: MAX_CALLS_PER_DAY,
    p_cooldown_hours: rules.tokenCooldownHours,
    p_window_hours: rules.callWindowHours,
  });
  if (error) {
    if (error.message.includes("daily_limit")) throw new ApiError(429, "daily_limit", MSG.daily_limit);
    if (error.message.includes("token_cooldown")) throw new ApiError(409, "token_cooldown", MSG.token_cooldown(symbol));
    throw new Error(`insert_call: ${error.message}`);
  }
  const call = data as CallRow;
  return { call, excluded: call.result === "excluded", callsLeftToday: Math.max(0, MAX_CALLS_PER_DAY - used - 1) };
}
