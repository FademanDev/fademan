import { ApiError, clientIp, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { buildMessageFor } from "@/lib/auth/message";
import { getSession } from "@/lib/auth/current";
import { generateNonce, nonceExpiry } from "@/lib/auth/nonce";
import { tryNormalizeAddress } from "@/lib/auth/address";

interface Body {
  address?: unknown;
  /** Omitted = login. `link_pumpfun` needs a session for the same address (Callouts section). */
  purpose?: unknown;
}

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const body = await readJson<Body>(req);
  const address = tryNormalizeAddress(body.address);
  if (address === null) throw new ApiError(400, "bad_request", "Invalid address.");
  const purpose = body.purpose === undefined || body.purpose === "login" ? "login" : body.purpose === "link_pumpfun" ? "link_pumpfun" : null;
  if (purpose === null) throw new ApiError(400, "bad_request", "Invalid purpose.");
  if (purpose === "link_pumpfun") {
    const session = getSession(req);
    if (!session) throw new ApiError(401, "unauthorized", MSG.auth_session_expired);
    if (session.address !== address) throw new ApiError(403, "address_mismatch", MSG.auth_mismatch);
  }

  await enforceRateLimit("nonce_ip", clientIp(req), MSG.rate_limited);
  await enforceRateLimit("nonce_address", address, MSG.rate_limited);

  const issued = new Date();
  const nonce = generateNonce();
  const { error } = await getServiceClient().from("auth_nonces").insert({
    nonce,
    address,
    purpose,
    issued_at: issued.toISOString(),
    expires_at: nonceExpiry(issued).toISOString(),
  });
  if (error) throw new Error(`auth_nonces insert: ${error.message}`);

  const issuedAt = issued.toISOString();
  const env = getEnv();
  const message = buildMessageFor(purpose, { address, uri: env.appUrl, cluster: env.solanaCluster, nonce, issuedAt });
  return json({ nonce, issuedAt, message }, { status: 201 });
});
