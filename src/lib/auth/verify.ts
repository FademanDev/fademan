/** ed25519 signature verification with tweetnacl + bs58 (brief "Auth wallet"). Pure (no I/O), client-safe. */
import nacl from "tweetnacl";
import bs58 from "bs58";
import { isSolanaAddress } from "@/lib/auth/address";

/** A detached ed25519 signature is 64 bytes → 86-88 base58 characters. */
export const SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

export function isSignatureFormat(signature: string): boolean {
  return SIGNATURE_RE.test(signature);
}

/**
 * True when `signatureBase58` is a valid detached ed25519 signature of `message` by the key `address`.
 * Any decoding problem returns false; nothing throws.
 */
export async function verifySignedMessage(message: string, signatureBase58: string, address: string): Promise<boolean> {
  if (!isSolanaAddress(address) || !isSignatureFormat(signatureBase58)) return false;
  try {
    const pub = bs58.decode(address);
    const sig = bs58.decode(signatureBase58);
    if (pub.length !== nacl.sign.publicKeyLength || sig.length !== nacl.sign.signatureLength) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, pub);
  } catch {
    return false;
  }
}

/** Test helper: sign with a 64-byte secret key and return base58. Not used by routes. */
export function signMessageForTest(message: string, secretKey: Uint8Array): string {
  return bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), secretKey));
}
