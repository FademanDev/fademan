/**
 * Sign-in / link messages (Elysium edition, 2026-12-03). Nine lines, EIP-4361-like but deliberately NOT EIP-4361: the
 * first line says "Elysium account" (not "Ethereum account"), so wallets treat it as a plain `personal_sign` text. The
 * Robinhood wording was tested by the owner with Phantom EVM on 2026-11-07; the Elysium wording is NOT yet tested in a
 * wallet. Template lines 396-403 with "Solana" → chain name (copy decision D5), plus URI and Chain ID lines
 * (ARCHITECTURE §6.1):
 *
 *   FADEMAN wants you to sign in with your Elysium account:
 *   <address, EIP-55>
 *
 *   <statement: one line>
 *
 *   URI: <uri>
 *   Chain ID: <99901|99801>
 *   Nonce: <nonce>
 *   Issued at: <ISO-8601>
 *
 * The server REBUILDS this text from stored data and compares it byte-for-byte with what the client signed, so a client
 * cannot slip extra text into a signed message, and the chain id is pinned. Pure, client-safe.
 */
import { toChecksum } from "@/lib/auth/address";
import type { NoncePurpose } from "@/types/domain";

export const SIGN_IN_HEADER = "FADEMAN wants you to sign in with your Elysium account:";
/** Login statement [ASUMSI]. */
export const STATEMENT = "Sign in to FADEMAN. No transaction, no approval.";
/** Link statement (owner-approved copy 2026-11-14, chain name 2026-12-03; [ASUMSI] until Bimo confirms): buys become UP calls. */
export const LINK_STATEMENT = "Count this wallet's buys on Elysium as UP calls on FADEMAN. Only buys after this signature count.";

export interface SignMessageInput {
  /** Any case; rendered as EIP-55 checksum (what wallets show). */
  address: string;
  /** App origin, e.g. https://thefademan.lol (from NEXT_PUBLIC_APP_URL). */
  uri: string;
  /** Target chain id (CHAIN_ID). */
  chainId: number;
  nonce: string;
  /** ISO-8601 UTC, exactly as stored in auth_nonces.issued_at. */
  issuedAt: string;
}

/** Lines of the frame with free-form address/nonce/time texts, shared by the builders and the UI preview. */
export function messageLines(statement: string, parts: { address: string; uri: string; chainId: string; nonce: string; issuedAt: string }): string[] {
  return [
    SIGN_IN_HEADER,
    parts.address,
    "",
    statement,
    "",
    `URI: ${parts.uri}`,
    `Chain ID: ${parts.chainId}`,
    `Nonce: ${parts.nonce}`,
    `Issued at: ${parts.issuedAt}`,
  ];
}

function frame(input: SignMessageInput, statement: string): string {
  return messageLines(statement, {
    address: toChecksum(input.address), uri: input.uri, chainId: String(input.chainId), nonce: input.nonce, issuedAt: input.issuedAt,
  }).join("\n");
}

export function buildSignMessage(input: SignMessageInput): string {
  return frame(input, STATEMENT);
}

/** Message signed to link the wallet's buys (purpose `link_onchain`). Same frame as sign-in, different statement. */
export function buildLinkMessage(input: SignMessageInput): string {
  return frame(input, LINK_STATEMENT);
}

export function buildMessageFor(purpose: NoncePurpose, input: SignMessageInput): string {
  return purpose === "link_onchain" ? buildLinkMessage(input) : buildSignMessage(input);
}

/** Server-side check: the message the client claims to have signed must equal the rebuilt one. */
export function messageMatches(expected: SignMessageInput, received: string): boolean {
  return buildSignMessage(expected) === received;
}
