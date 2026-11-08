/**
 * Sign-in message format (EIP-4361/SIWE-like; template lines 396-403 with "Solana" → "Robinhood Chain" per the
 * owner's copy decision D5, plus URI and Chain ID lines, ARCHITECTURE §6.1).
 * The server REBUILDS this message from stored data and compares it byte-for-byte with what the client signed,
 * so a client cannot slip extra text into a signed message, and the chain id is pinned. Pure.
 */
import { toChecksum } from "@/lib/auth/address";

export const SIGN_IN_HEADER = "FADEMAN wants you to sign in with your Robinhood Chain account:";
/** Login statement [ASUMSI]. */
export const STATEMENT = "Sign in to FADEMAN. No transaction, no approval.";

export interface SignMessageInput {
  /** Any case; rendered as EIP-55 checksum (what wallets show). */
  address: string;
  /** App origin, e.g. https://fademan.example (from NEXT_PUBLIC_APP_URL). */
  uri: string;
  /** Target chain id (CHAIN_ID). */
  chainId: number;
  nonce: string;
  /** ISO-8601 UTC, exactly as stored in auth_nonces.issued_at. */
  issuedAt: string;
}

export function buildSignMessage(input: SignMessageInput): string {
  return [
    SIGN_IN_HEADER,
    toChecksum(input.address),
    "",
    STATEMENT,
    "",
    `URI: ${input.uri}`,
    `Chain ID: ${input.chainId}`,
    `Nonce: ${input.nonce}`,
    `Issued at: ${input.issuedAt}`,
  ].join("\n");
}

/** Link statement, template lines 399-400 with "pump.fun" → "Axiom" (owner decision K5, 2026-11-09). */
export const LINK_AXIOM_LINES = ["Link this wallet's Axiom callouts to FADEMAN.", "Only callouts posted after this signature count."] as const;

/** Message signed to link Axiom callouts (purpose `link_axiom`). Same frame as sign-in, different statement. */
export function buildLinkMessage(input: SignMessageInput): string {
  return [
    SIGN_IN_HEADER,
    toChecksum(input.address),
    "",
    ...LINK_AXIOM_LINES,
    "",
    `URI: ${input.uri}`,
    `Chain ID: ${input.chainId}`,
    `Nonce: ${input.nonce}`,
    `Issued at: ${input.issuedAt}`,
  ].join("\n");
}

/** Message for a nonce purpose. */
export function buildMessageFor(purpose: "login" | "link_axiom", input: SignMessageInput): string {
  return purpose === "link_axiom" ? buildLinkMessage(input) : buildSignMessage(input);
}

/** Server-side check: the message the client claims to have signed must equal the rebuilt one. */
export function messageMatches(expected: SignMessageInput, received: string): boolean {
  return buildSignMessage(expected) === received;
}
