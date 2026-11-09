/** Used by /api/auth/verify: validate nonce + signature, then burn the nonce. */
import "server-only";
import { getEnv } from "@/lib/env";
import { ApiError } from "@/lib/http";
import { MSG } from "@/lib/messages";
import { getServiceClient } from "@/lib/supabase/server";
import { buildMessageFor } from "@/lib/auth/message";
import type { NoncePurpose } from "@/types/domain";
import { checkNonce, isNonceFormat } from "@/lib/auth/nonce";
import { isSignatureFormat, verifySignedMessage } from "@/lib/auth/verify";
import { tryNormalizeAddress } from "@/lib/auth/address";

export interface SignedClaim {
  address: string;
  nonce: string;
  signature: string;
  message: string;
}

export function parseSignedClaim(body: unknown): SignedClaim {
  const b = (body ?? {}) as Record<string, unknown>;
  const address = tryNormalizeAddress(b.address);
  const nonce = typeof b.nonce === "string" ? b.nonce.trim() : "";
  const signature = typeof b.signature === "string" ? b.signature.trim() : "";
  const message = typeof b.message === "string" ? b.message : "";
  if (address === null || !isNonceFormat(nonce) || !isSignatureFormat(signature) || !message) {
    throw new ApiError(400, "bad_request", "Invalid sign-in payload.");
  }
  return { address, nonce, signature, message };
}

/**
 * Verifies a signed claim for `purpose` (login by default, or link_pumpfun) and marks the nonce used
 * (single use, atomic on used_at IS NULL). Throws 401 with the canonical message on any failure.
 */
export async function consumeSignedNonce(claim: SignedClaim, expiredMessage: string, purpose: NoncePurpose = "login"): Promise<void> {
  const db = getServiceClient();
  const { data: row, error } = await db
    .from("auth_nonces")
    .select("nonce, address, purpose, issued_at, expires_at, used_at")
    .eq("nonce", claim.nonce)
    .maybeSingle();
  if (error) throw new Error(`auth_nonces select: ${error.message}`);
  if (!row) throw new ApiError(401, "nonce_invalid", expiredMessage);

  const state = checkNonce(
    { nonce: row.nonce, address: row.address, purpose: row.purpose, issuedAt: row.issued_at, expiresAt: row.expires_at, usedAt: row.used_at },
    { address: claim.address, purpose },
    new Date(),
  );
  if (state === "used" || state === "expired") throw new ApiError(401, "nonce_" + state, expiredMessage);
  if (state !== "ok") throw new ApiError(401, "nonce_mismatch", MSG.auth_mismatch);

  const env = getEnv();
  const expected = buildMessageFor(purpose, {
    address: claim.address,
    uri: env.appUrl,
    cluster: env.solanaCluster,
    nonce: claim.nonce,
    issuedAt: new Date(row.issued_at).toISOString(),
  });
  if (expected !== claim.message) throw new ApiError(401, "message_mismatch", MSG.auth_mismatch);
  if (!(await verifySignedMessage(expected, claim.signature, claim.address))) throw new ApiError(401, "signature_invalid", MSG.auth_mismatch);

  // Burn the nonce; the filter on used_at IS NULL makes a concurrent second use fail.
  const { data: burned, error: updErr } = await db
    .from("auth_nonces")
    .update({ used_at: new Date().toISOString() })
    .eq("nonce", claim.nonce)
    .is("used_at", null)
    .select("nonce");
  if (updErr) throw new Error(`auth_nonces update: ${updErr.message}`);
  if (!burned || burned.length === 0) throw new ApiError(401, "nonce_used", expiredMessage);
}
