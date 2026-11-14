/**
 * EVM address helpers. Storage/comparison form is LOWERCASE 0x + 40 hex; display form is EIP-55 checksum.
 * Pure and client-safe (used by WrongScore.tsx and the API routes).
 */
import { getAddress } from "viem";

export const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
export type LowerAddress = `0x${string}`;

export function isEvmAddress(v: unknown): v is string {
  return typeof v === "string" && EVM_ADDRESS_RE.test(v);
}

/** Canonical lowercase form; throws on anything that is not a 0x address. */
export function normalizeAddress(v: string): LowerAddress {
  const t = v.trim();
  if (!EVM_ADDRESS_RE.test(t)) throw new TypeError("not an EVM address");
  return t.toLowerCase() as LowerAddress;
}

export function tryNormalizeAddress(v: unknown): LowerAddress | null {
  return isEvmAddress(v) ? (v.trim().toLowerCase() as LowerAddress) : null;
}

/** EIP-55 checksum form (what wallets display). Throws on invalid input. */
export function toChecksum(v: string): string {
  return getAddress(v.trim());
}

export function sameAddress(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
