import { ApiError, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { requireSession } from "@/lib/auth/current";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { getServiceClient } from "@/lib/supabase/server";
import { fetchCallout, parseCalloutUrl } from "@/lib/pumpfun";
import { importCallout } from "@/lib/callouts";
import { toPublicCall, type WalletRow } from "@/types/db";

/** POST /api/callouts/manual { url } — fallback when automatic import is paused (USER_FLOWS §7.3). */
export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  const body = (await readJson<{ url?: unknown }>(req)) ?? {};
  const id = typeof body.url === "string" ? parseCalloutUrl(body.url) : null;
  if (!id) throw new ApiError(400, "bad_link", MSG.co_bad_link);
  await enforceRateLimit("callouts_address", session.address, MSG.rate_limited);

  const { data: wallet, error } = await getServiceClient().from("wallets").select("address, pumpfun_linked_at").eq("address", session.address).maybeSingle();
  if (error) throw new Error(`wallets select: ${error.message}`);
  if (!wallet?.pumpfun_linked_at) throw new ApiError(403, "not_linked", MSG.co_link_first);

  let callout;
  try {
    callout = await fetchCallout(id);
  } catch {
    throw new ApiError(502, "pumpfun_failed", MSG.co_pumpfun_down);
  }
  if (callout.creator !== session.address) throw new ApiError(403, "not_yours", MSG.co_not_yours);

  const outcome = await importCallout(wallet as Pick<WalletRow, "address" | "pumpfun_linked_at">, callout);
  if (outcome.status === "imported") {
    return json({ call: toPublicCall(outcome.call), excluded: outcome.excluded }, { status: 201 });
  }
  switch (outcome.reason) {
    case "duplicate": throw new ApiError(409, "duplicate", MSG.co_already);
    case "before_link": throw new ApiError(422, "before_link", MSG.co_before_link);
    case "token_not_open": throw new ApiError(422, "token_not_open", MSG.token_not_open(callout.symbol ?? "That token"));
    case "token_blocked": throw new ApiError(422, "token_blocked", MSG.token_excluded(callout.symbol ?? "That token"));
    case "token_cooldown": throw new ApiError(422, "token_cooldown", MSG.co_same_token);
    case "daily_limit": throw new ApiError(422, "daily_limit", MSG.co_daily_limit);
    case "below_min_hold": throw new ApiError(403, "below_min_hold", MSG.below_min_hold);
    case "price_unavailable": throw new ApiError(502, "price_unavailable", MSG.price_unavailable);
    default: throw new ApiError(422, outcome.code, MSG.generic);
  }
});
