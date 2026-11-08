/**
 * AES-256-GCM sealing for integration session tokens stored in `integration_sessions` (Plan A, Axiom).
 * The key (INTEGRATION_TOKEN_KEY, 64 hex) lives only in env. Same format as scripts/seed-axiom-session.mjs.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface Sealed {
  /** base64 */
  ciphertext: string;
  /** base64, 12 bytes */
  iv: string;
  /** base64, 16 bytes */
  tag: string;
}

function keyFrom(hex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("integration key must be 64 hex characters");
  return Buffer.from(hex, "hex");
}

export function seal(plaintext: string, keyHex: string, iv: Buffer = randomBytes(12)): Sealed {
  const cipher = createCipheriv("aes-256-gcm", keyFrom(keyHex), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

/** Throws when the key is wrong or the data was tampered with. */
export function unseal(sealed: Sealed, keyHex: string): string {
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(keyHex), Buffer.from(sealed.iv, "base64"));
  decipher.setAuthTag(Buffer.from(sealed.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, "base64")), decipher.final()]).toString("utf8");
}
