/** Nonce generation and validity. Generation uses Web Crypto (available in Node ≥ 19 and the browser). Pure otherwise. */
import { NONCE_TTL_MIN } from "@/lib/rules";
import { sameAddress } from "@/lib/auth/address";
import type { NoncePurpose } from "@/types/domain";

export const NONCE_BYTES = 16;
const HEX_RE = /^[0-9a-f]{32}$/;

export function generateNonce(random: (bytes: Uint8Array) => Uint8Array = (b) => globalThis.crypto.getRandomValues(b)): string {
  const bytes = random(new Uint8Array(NONCE_BYTES));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isNonceFormat(nonce: string): boolean {
  return HEX_RE.test(nonce);
}

export function nonceExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + NONCE_TTL_MIN * 60_000);
}

export interface StoredNonce {
  nonce: string;
  address: string;
  purpose: NoncePurpose;
  issuedAt: string;
  expiresAt: string;
  usedAt: string | null;
}

export type NonceCheck = "ok" | "used" | "expired" | "address_mismatch" | "purpose_mismatch";

/** Validity of a stored nonce for a verify attempt at `now`. A nonce issued for another purpose (login vs link) is refused. Addresses compare exactly (base58). */
export function checkNonce(stored: StoredNonce, claim: { address: string; purpose?: NoncePurpose }, now: Date): NonceCheck {
  if (stored.usedAt !== null) return "used";
  if (new Date(stored.expiresAt).getTime() <= now.getTime()) return "expired";
  if (!sameAddress(stored.address, claim.address)) return "address_mismatch";
  if (stored.purpose !== (claim.purpose ?? "login")) return "purpose_mismatch";
  return "ok";
}
