import { ApiError, clientIp, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { buildSignMessage } from "@/lib/auth/message";
import { generateNonce, nonceExpiry } from "@/lib/auth/nonce";
import { tryNormalizeAddress } from "@/lib/auth/address";

interface Body {
  address?: unknown;
}

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const body = await readJson<Body>(req);
  const address = tryNormalizeAddress(body.address);
  if (address === null) throw new ApiError(400, "bad_request", "Invalid address.");

  await enforceRateLimit("nonce_ip", clientIp(req), MSG.rate_limited);
  await enforceRateLimit("nonce_address", address, MSG.rate_limited);

  const issued = new Date();
  const nonce = generateNonce();
  const { error } = await getServiceClient().from("auth_nonces").insert({
    nonce,
    address,
    purpose: "login",
    issued_at: issued.toISOString(),
    expires_at: nonceExpiry(issued).toISOString(),
  });
  if (error) throw new Error(`auth_nonces insert: ${error.message}`);

  const issuedAt = issued.toISOString();
  const env = getEnv();
  const message = buildSignMessage({ address, uri: env.appUrl, chainId: env.chainId, nonce, issuedAt });
  return json({ nonce, issuedAt, message }, { status: 201 });
});
