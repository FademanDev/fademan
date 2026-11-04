/**
 * Sign-in message format (Sign-In-With-Solana style; template lines 396-403 plus a URI line, ARCHITECTURE §6.1).
 * The server REBUILDS this message from stored data and compares it byte-for-byte with what the client signed,
 * so a client cannot slip extra text into a signed message. Pure.
 */
import type { NoncePurpose } from "@/types/domain";

/** Login statement [ASUMSI]; link statement verbatim from the template. */
export const STATEMENTS: Record<NoncePurpose, string> = {
  login: "Sign in to FADEMAN. No transaction, no approval.",
  link_pumpfun: "Link this wallet's pump.fun callouts to FADEMAN.\nOnly callouts posted after this signature count.",
};

export interface SignMessageInput {
  address: string;
  purpose: NoncePurpose;
  /** App origin, e.g. https://fademan.example (from NEXT_PUBLIC_APP_URL). */
  uri: string;
  nonce: string;
  /** ISO-8601 UTC, exactly as stored in auth_nonces.issued_at. */
  issuedAt: string;
}

export function buildSignMessage(input: SignMessageInput): string {
  return [
    "FADEMAN wants you to sign in with your Solana account:",
    input.address,
    "",
    STATEMENTS[input.purpose],
    "",
    `URI: ${input.uri}`,
    `Nonce: ${input.nonce}`,
    `Issued at: ${input.issuedAt}`,
  ].join("\n");
}

/** Server-side check: the message the client claims to have signed must equal the rebuilt one. */
export function messageMatches(expected: SignMessageInput, received: string): boolean {
  return buildSignMessage(expected) === received;
}
