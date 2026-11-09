/**
 * Solana address helpers (base58 public keys, 32 bytes). Addresses are CASE-SENSITIVE: they are stored, compared and
 * displayed exactly as given (no lowercasing, unlike the Robinhood Chain edition). Pure and client-safe.
 */
import bs58 from "bs58";

export const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** True for a base58 string that decodes to a 32-byte public key. */
export function isSolanaAddress(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (!SOLANA_ADDRESS_RE.test(t)) return false;
  try {
    return bs58.decode(t).length === 32;
  } catch {
    return false;
  }
}

/** Trimmed address; throws on anything that is not a Solana public key. */
export function normalizeAddress(v: string): string {
  const t = v.trim();
  if (!isSolanaAddress(t)) throw new TypeError("not a Solana address");
  return t;
}

export function tryNormalizeAddress(v: unknown): string | null {
  return isSolanaAddress(v) ? v.trim() : null;
}

/** Exact comparison (base58 is case-sensitive). */
export function sameAddress(a: string, b: string): boolean {
  return a.trim() === b.trim();
}
