/** Deterministic Solana test keys (ed25519 from a fixed seed). Test-only. */
import nacl from "tweetnacl";
import bs58 from "bs58";

export function keypairFromSeed(byte: number): { address: string; secretKey: Uint8Array } {
  const kp = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(byte));
  return { address: bs58.encode(kp.publicKey), secretKey: kp.secretKey };
}

/** A valid base58 public key that is nobody's wallet in particular. */
export function addr(byte: number): string {
  return keypairFromSeed(byte).address;
}
