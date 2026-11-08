/**
 * Integration session storage (table `integration_sessions`, migration 0005). Tokens are sealed with AES-256-GCM
 * (INTEGRATION_TOKEN_KEY) and never logged. A lease (`claim_integration_lease`) makes sure only one run refreshes a
 * rotating refresh token at a time; a second run skips instead of racing (a lost rotation would kill the session).
 */
import "server-only";
import { getServiceClient } from "@/lib/supabase/server";
import { seal, unseal } from "@/lib/callouts/session-crypto";

export interface SessionTokens {
  refreshToken: string;
  accessToken: string | null;
  accessExpiresAt: Date | null;
}

interface SessionRow {
  provider: string;
  ciphertext: string;
  iv: string;
  tag: string;
  access_ciphertext: string | null;
  access_iv: string | null;
  access_tag: string | null;
  access_expires_at: string | null;
}

/** True when this run got the lease for `provider` (atomic in SQL). */
export async function claimLease(provider: string, leaseSeconds: number): Promise<boolean> {
  const { data, error } = await getServiceClient().rpc("claim_integration_lease", { p_provider: provider, p_lease_seconds: leaseSeconds });
  if (error) throw new Error(`claim_integration_lease: ${error.message}`);
  return data === true;
}

export async function releaseLease(provider: string): Promise<void> {
  const { error } = await getServiceClient().from("integration_sessions").update({ lease_until: null }).eq("provider", provider);
  if (error) throw new Error(`integration_sessions release: ${error.message}`);
}

export async function loadTokens(provider: string, keyHex: string): Promise<SessionTokens | null> {
  const { data, error } = await getServiceClient()
    .from("integration_sessions")
    .select("provider, ciphertext, iv, tag, access_ciphertext, access_iv, access_tag, access_expires_at")
    .eq("provider", provider)
    .maybeSingle();
  if (error) throw new Error(`integration_sessions select: ${error.message}`);
  if (!data) return null;
  const r = data as SessionRow;
  const refreshToken = unseal({ ciphertext: r.ciphertext, iv: r.iv, tag: r.tag }, keyHex);
  const accessToken = r.access_ciphertext && r.access_iv && r.access_tag ? unseal({ ciphertext: r.access_ciphertext, iv: r.access_iv, tag: r.access_tag }, keyHex) : null;
  return { refreshToken, accessToken, accessExpiresAt: r.access_expires_at ? new Date(r.access_expires_at) : null };
}

/** Persist rotated tokens. Must run BEFORE the new access token is used, so a crash cannot lose the rotation. */
export async function saveTokens(provider: string, keyHex: string, tokens: SessionTokens): Promise<void> {
  const r = seal(tokens.refreshToken, keyHex);
  const a = tokens.accessToken ? seal(tokens.accessToken, keyHex) : null;
  const { error } = await getServiceClient()
    .from("integration_sessions")
    .update({
      ciphertext: r.ciphertext,
      iv: r.iv,
      tag: r.tag,
      access_ciphertext: a?.ciphertext ?? null,
      access_iv: a?.iv ?? null,
      access_tag: a?.tag ?? null,
      access_expires_at: tokens.accessExpiresAt?.toISOString() ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("provider", provider);
  if (error) throw new Error(`integration_sessions update: ${error.message}`);
}
