/**
 * EIP-191 (`personal_sign`) verification with viem. Pure (no I/O, no RPC): recovers the secp256k1 signer
 * and compares it with the claimed address. EOA only in Phase 4A; `verifier` can be swapped for
 * `publicClient.verifyMessage` (ERC-1271/6492) in Phase 4B [TERBUKA].
 */
import { verifyMessage } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { isEvmAddress } from "@/lib/auth/address";

/** 65-byte EOA signature (r, s, v) as 0x hex. */
export const SIGNATURE_RE = /^0x[0-9a-fA-F]{130}$/;

export type MessageVerifier = (args: { address: `0x${string}`; message: string; signature: `0x${string}` }) => Promise<boolean>;

export function isSignatureFormat(v: unknown): v is `0x${string}` {
  return typeof v === "string" && SIGNATURE_RE.test(v);
}

/** True when `signature` is a valid EIP-191 signature of `message` by `address`. Never throws. */
export async function verifySignedMessage(message: string, signature: string, address: string, verifier: MessageVerifier = verifyMessage): Promise<boolean> {
  if (!isEvmAddress(address) || !isSignatureFormat(signature)) return false;
  try {
    return await verifier({ address: address as `0x${string}`, message, signature });
  } catch {
    return false;
  }
}

/** Test helper: sign with a private key (0x + 64 hex). Not used by routes. */
export async function signMessageForTest(message: string, privateKey: `0x${string}`): Promise<`0x${string}`> {
  return privateKeyToAccount(privateKey).signMessage({ message });
}
