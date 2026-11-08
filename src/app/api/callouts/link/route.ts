/**
 * Link / unlink a wallet's Axiom callouts (F6 replacement, Plan A 2026-11-09; template section "Fade your own callouts").
 * GET: link status of the signed-in wallet. POST: signed `link_axiom` message → wallets.axiom_linked_at = now
 * (only callouts posted after this count, brief "Callout dari tautan onward"). DELETE: stop importing.
 */
import { ApiError, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { requireSession } from "@/lib/auth/current";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { deskClosed, getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { consumeSignedNonce, parseSignedClaim } from "@/lib/auth/consume-nonce";

async function linkedAt(address: string): Promise<string | null> {
  const { data, error } = await getServiceClient().from("wallets").select("axiom_linked_at").eq("address", address).maybeSingle();
  if (error) throw new Error(`wallets select: ${error.message}`);
  return (data as { axiom_linked_at: string | null } | null)?.axiom_linked_at ?? null;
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

  await consumeSignedNonce(claim, MSG.auth_expired, "link_axiom");

  const now = new Date().toISOString();
  const { error } = await getServiceClient().from("wallets").upsert({ address: session.address, axiom_linked_at: now }, { onConflict: "address" });
  if (error) throw new Error(`wallets upsert: ${error.message}`);
  return json({ address: session.address, linkedAt: now });
});

export const DELETE = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  const { error } = await getServiceClient().from("wallets").update({ axiom_linked_at: null }).eq("address", session.address);
  if (error) throw new Error(`wallets update: ${error.message}`);
  return json({ address: session.address, linkedAt: null });
});
