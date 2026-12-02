/**
 * Link / unlink a wallet's buys (brief F6 on Elysium; owner decisions 2026-11-14 and 2026-12-03; section "Fade your own callouts").
 * GET: link status of the signed-in wallet. POST: signed `link_onchain` message → wallets.onchain_linked_at = now
 * (only buys after this count, brief "Callout dari tautan onward"); a repeat link while still linked keeps the first
 * time. DELETE: stop importing (the next link starts over).
 */
import { ApiError, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { requireSession } from "@/lib/auth/current";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { deskClosed, getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { consumeSignedNonce, parseSignedClaim } from "@/lib/auth/consume-nonce";

async function linkedAt(address: string): Promise<string | null> {
  const { data, error } = await getServiceClient().from("wallets").select("onchain_linked_at").eq("address", address).maybeSingle();
  if (error) throw new Error(`wallets select: ${error.message}`);
  return (data as { onchain_linked_at: string | null } | null)?.onchain_linked_at ?? null;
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

  await consumeSignedNonce(claim, MSG.auth_expired, "link_onchain");

  // Signing again while still linked (second tab, stale page) keeps the original start: consent never lapsed, so buys
  // made in between still count. Only DELETE (Unlink) ends consent; the next link then starts from its own signature.
  const existing = await linkedAt(session.address);
  if (existing !== null) return json({ address: session.address, linkedAt: existing });

  const now = new Date().toISOString();
  const { error } = await getServiceClient().from("wallets").upsert({ address: session.address, onchain_linked_at: now }, { onConflict: "address" });
  if (error) throw new Error(`wallets upsert: ${error.message}`);
  return json({ address: session.address, linkedAt: now });
});

export const DELETE = handle(async (req) => {
  requireSameOrigin(req);
  const session = requireSession(req);
  const { error } = await getServiceClient().from("wallets").update({ onchain_linked_at: null }).eq("address", session.address);
  if (error) throw new Error(`wallets update: ${error.message}`);
  return json({ address: session.address, linkedAt: null });
});
