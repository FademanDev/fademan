import { ApiError, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { requireSession } from "@/lib/auth/current";
import { MSG } from "@/lib/messages";
import { getServiceClient } from "@/lib/supabase/server";
import { consumeSignedNonce, parseSignedClaim } from "@/lib/auth/consume-nonce";

/** POST /api/callouts/link — second signature (purpose link_pumpfun) binds the pump.fun profile to the session wallet. */
export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  const claim = parseSignedClaim(await readJson(req), session.address);
  const db = getServiceClient();

  const { data: wallet, error } = await db.from("wallets").select("pumpfun_linked_at").eq("address", session.address).maybeSingle();
  if (error) throw new Error(`wallets select: ${error.message}`);
  if (wallet?.pumpfun_linked_at) throw new ApiError(409, "already_linked", MSG.co_already_linked);

  await consumeSignedNonce(claim, "link_pumpfun", MSG.link_expired);

  const linkedAt = new Date().toISOString();
  const { error: updErr } = await db.from("wallets").update({ pumpfun_linked_at: linkedAt }).eq("address", session.address).is("pumpfun_linked_at", null);
  if (updErr) throw new Error(`wallets update: ${updErr.message}`);
  return json({ pumpfunLinkedAt: linkedAt });
});
