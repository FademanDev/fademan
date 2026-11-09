import { ApiError, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { requireSession } from "@/lib/auth/current";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { createCall } from "@/lib/calls";
import { buildTicket } from "@/lib/ticket";
import { getServiceClient } from "@/lib/supabase/server";
import { isSolanaAddress, tryNormalizeAddress } from "@/lib/auth/address";
import { CONFIDENCE_MAX, CONFIDENCE_MIN, FEED_LIMIT, THESIS_MAX_LEN } from "@/lib/rules";
import { toPublicCall, type CallRow } from "@/types/db";
import type { Direction } from "@/types/domain";

interface Body {
  mint?: unknown;
  direction?: unknown;
  confidence?: unknown;
  thesis?: unknown;
}

/** POST /api/calls — body is ONLY { mint, direction, confidence, thesis }; anything else is ignored. */
export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  const body = await readJson<Body>(req);

  const mint = tryNormalizeAddress(body.mint) ?? "";
  const direction = body.direction === "up" || body.direction === "down" ? (body.direction as Direction) : null;
  const confidence = typeof body.confidence === "number" && Number.isInteger(body.confidence) ? body.confidence : null;
  const thesisRaw = body.thesis === undefined || body.thesis === null ? "" : typeof body.thesis === "string" ? body.thesis.trim() : null;
  if (
    !isSolanaAddress(mint) || direction === null || confidence === null ||
    confidence < CONFIDENCE_MIN || confidence > CONFIDENCE_MAX ||
    thesisRaw === null || thesisRaw.length > THESIS_MAX_LEN
  ) {
    throw new ApiError(400, "invalid_call", MSG.call_invalid);
  }

  await enforceRateLimit("calls_address", session.address, MSG.rate_limited);

  const created = await createCall({
    address: session.address,
    mint,
    direction,
    confidence,
    thesis: thesisRaw.length ? thesisRaw : null,
    createdAt: new Date(),
  });
  const call = toPublicCall(created.call);
  const ticket = buildTicket({
    symbol: call.symbol, direction: call.direction, confidence: call.confidence, thesis: call.thesis,
    result: call.result, mcStart: call.mcStart, settlesAt: call.expiresAt,
  });
  return json(
    {
      call,
      ticket,
      callsLeftToday: created.callsLeftToday,
      message: created.excluded ? MSG.excluded_liquidity(call.symbol) : MSG.locked,
      excluded: created.excluded,
    },
    { status: 201 },
  );
});

/** GET /api/calls?address=&limit=&settled=1&source=desk|pumpfun|onchain|imported — public list; calls on blocked mints are never returned. */
export const GET = handle(async (req) => {
  const url = new URL(req.url);
  const addressRaw = url.searchParams.get("address");
  const address = addressRaw === null ? null : tryNormalizeAddress(addressRaw);
  const settledOnly = url.searchParams.get("settled") === "1";
  const sourceRaw = url.searchParams.get("source");
  if (sourceRaw !== null && !["desk", "pumpfun", "onchain", "imported"].includes(sourceRaw)) throw new ApiError(400, "bad_source", "Invalid source.");
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? FEED_LIMIT) || FEED_LIMIT));
  if (addressRaw !== null && address === null) throw new ApiError(400, "bad_address", "Invalid address.");

  const db = getServiceClient();
  let q = db.from("calls").select("*").limit(limit);
  if (address) q = q.eq("address", address);
  if (sourceRaw === "imported") q = q.in("source", ["pumpfun", "onchain"]);
  else if (sourceRaw) q = q.eq("source", sourceRaw);
  if (settledOnly) q = q.in("result", ["right", "wrong", "void"]).order("settled_at", { ascending: false });
  else q = q.order("created_at", { ascending: false });
  const { data, error } = await q;
  if (error) throw new Error(`calls select: ${error.message}`);

  const { data: blocked } = await db.from("token_rules").select("mint").eq("blocked", true);
  const blockedSet = new Set((blocked ?? []).map((b) => b.mint as string));
  const calls = ((data ?? []) as CallRow[]).filter((c) => !blockedSet.has(c.mint)).map(toPublicCall);
  return json({ calls });
});
