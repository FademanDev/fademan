/** ed25519 signature verification with tweetnacl + bs58. Pure (no I/O). */
import nacl from "tweetnacl";
import bs58 from "bs58";

const BASE58_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isBase58Address(address: string): boolean {
  if (!BASE58_ADDRESS_RE.test(address)) return false;
  try {
    return bs58.decode(address).length === 32;
  } catch {
    return false;
  }
}

/**
 * Verify that `signatureBase58` is a valid detached ed25519 signature of `message` by the key `address`.
 * Any decoding problem returns false; nothing throws.
 */
export function verifySignedMessage(message: string, signatureBase58: string, address: string): boolean {
  try {
    const pub = bs58.decode(address);
    const sig = bs58.decode(signatureBase58);
    if (pub.length !== nacl.sign.publicKeyLength || sig.length !== nacl.sign.signatureLength) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, pub);
  } catch {
    return false;
  }
}

/** Test helper: sign with a secret key (64 bytes) and return base58. Not used by routes. */
export function signMessageForTest(message: string, secretKey: Uint8Array): string {
  return bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), secretKey));
}
