/** Deterministic EVM test addresses and keys. Test-only. */
import { privateKeyToAccount } from "viem/accounts";

const hexByte = (byte: number): string => (byte & 0xff).toString(16).padStart(2, "0");

/** A well-formed lowercase 0x address that is nobody's wallet in particular (byte 0xa1 → 0xa1a1…a1). */
export function addr(byte: number): `0x${string}` {
  return `0x${hexByte(byte).repeat(20)}`;
}

/** Private key + its lowercase address, from a fixed seed byte (never 0). */
export function keyFromSeed(byte: number): { privateKey: `0x${string}`; address: `0x${string}` } {
  const privateKey = `0x${hexByte(byte === 0 ? 1 : byte).repeat(32)}` as `0x${string}`;
  return { privateKey, address: privateKeyToAccount(privateKey).address.toLowerCase() as `0x${string}` };
}

/** 32-byte topic form of an address (as in ERC-20 Transfer logs). */
export function topic(address: string): string {
  return `0x${"0".repeat(24)}${address.slice(2).toLowerCase()}`;
}
