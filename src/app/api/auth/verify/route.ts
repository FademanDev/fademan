import { clientIp, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { getServiceClient } from "@/lib/supabase/server";
import { consumeSignedNonce, parseSignedClaim } from "@/lib/auth/consume-nonce";
import { sessionSetCookieHeader } from "@/lib/auth/current";

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const claim = parseSignedClaim(await readJson(req));
  await enforceRateLimit("verify_ip", clientIp(req), MSG.rate_limited);
  await enforceRateLimit("verify_address", claim.address, MSG.rate_limited);

  await consumeSignedNonce(claim, "login", MSG.auth_expired);

  const now = new Date().toISOString();
  const { error } = await getServiceClient()
    .from("wallets")
    .upsert({ address: claim.address, last_login_at: now }, { onConflict: "address" });
  if (error) throw new Error(`wallets upsert: ${error.message}`);

  return json({ address: claim.address }, { headers: { "set-cookie": sessionSetCookieHeader(claim.address) } });
});
