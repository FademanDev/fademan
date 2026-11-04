import { ApiError, clientIp, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { buildSignMessage } from "@/lib/auth/message";
import { generateNonce, nonceExpiry } from "@/lib/auth/nonce";
import { isBase58Address } from "@/lib/auth/verify";
import type { NoncePurpose } from "@/types/domain";

interface Body {
  address?: unknown;
  purpose?: unknown;
}

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const body = await readJson<Body>(req);
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const purpose = body.purpose === "login" || body.purpose === "link_pumpfun" ? (body.purpose as NoncePurpose) : null;
  if (!isBase58Address(address) || purpose === null) throw new ApiError(400, "bad_request", "Invalid address or purpose.");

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
  const message = buildSignMessage({ address, purpose, uri: getEnv().appUrl, nonce, issuedAt });
  return json({ nonce, issuedAt, message }, { status: 201 });
});
