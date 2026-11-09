/**
 * Link / unlink a wallet's outside calls (brief F6 "Impor callout pump.fun"; template section "Fade your own callouts").
 * Linking covers pump.fun callouts (dormant source) and buys from the wallet (Helius), owner decision 2026-11-09.
 * GET: link status of the signed-in wallet. POST: signed `link_pumpfun` message → wallets.pumpfun_linked_at = now
 * (only callouts/buys after this count, brief "Callout dari tautan onward"). DELETE: stop importing.
 */
import { ApiError, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { requireSession } from "@/lib/auth/current";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { deskClosed, getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { consumeSignedNonce, parseSignedClaim } from "@/lib/auth/consume-nonce";

async function linkedAt(address: string): Promise<string | null> {
  const { data, error } = await getServiceClient().from("wallets").select("pumpfun_linked_at").eq("address", address).maybeSingle();
  if (error) throw new Error(`wallets select: ${error.message}`);
  return (data as { pumpfun_linked_at: string | null } | null)?.pumpfun_linked_at ?? null;
}

export const GET = handle(async (req) => {
  const session = requireSession(req);
  return json({ address: session.address, linkedAt: await linkedAt(session.address) });
});

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  if (deskClosed(getEnv())) throw new ApiError(403, "desk_closed", MSG.desk_closed);
  const claim = parseSignedClaim(await readJson(req));
  if (claim.address !== session.address) throw new ApiError(403, "address_mismatch", MSG.auth_mismatch);
  await enforceRateLimit("link_address", session.address, MSG.rate_limited);

  await consumeSignedNonce(claim, MSG.auth_expired, "link_pumpfun");

  const now = new Date().toISOString();
  const { error } = await getServiceClient().from("wallets").upsert({ address: session.address, pumpfun_linked_at: now }, { onConflict: "address" });
  if (error) throw new Error(`wallets upsert: ${error.message}`);
  return json({ address: session.address, linkedAt: now });
});

export const DELETE = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  const { error } = await getServiceClient().from("wallets").update({ pumpfun_linked_at: null }).eq("address", session.address);
  if (error) throw new Error(`wallets update: ${error.message}`);
  return json({ address: session.address, linkedAt: null });
});
