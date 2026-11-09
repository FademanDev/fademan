/**
 * Sign-in / link message format (Sign-In-With-Solana style; template lines 396-403 plus URI and Cluster lines).
 * The server REBUILDS this message from stored data and compares it byte-for-byte with what the client signed,
 * so a client cannot slip extra text into a signed message, and the cluster is pinned. Pure, client-safe.
 */
import type { NoncePurpose } from "@/types/domain";

export const SIGN_IN_HEADER = "FADEMAN wants you to sign in with your Solana account:";
/** Login statement [ASUMSI]. */
export const STATEMENT = "Sign in to FADEMAN. No transaction, no approval.";
/** Link statement, template lines 399-400 verbatim. */
export const LINK_PUMPFUN_LINES = ["Link this wallet's pump.fun callouts to FADEMAN.", "Only callouts posted after this signature count."] as const;

export interface SignMessageInput {
  /** base58 address, exactly as connected. */
  address: string;
  /** App origin, e.g. https://fademan.example (from NEXT_PUBLIC_APP_URL). */
  uri: string;
  /** Target cluster (NEXT_PUBLIC_SOLANA_CLUSTER). */
  cluster: string;
  nonce: string;
  /** ISO-8601 UTC, exactly as stored in auth_nonces.issued_at. */
  issuedAt: string;
}

function frame(input: SignMessageInput, statement: readonly string[]): string {
  return [
    SIGN_IN_HEADER,
    input.address,
    "",
    ...statement,
    "",
    `URI: ${input.uri}`,
    `Cluster: ${input.cluster}`,
    `Nonce: ${input.nonce}`,
    `Issued at: ${input.issuedAt}`,
  ].join("\n");
}

export function buildSignMessage(input: SignMessageInput): string {
  return frame(input, [STATEMENT]);
}

/** Message signed to link callouts (purpose `link_pumpfun`). */
export function buildLinkMessage(input: SignMessageInput): string {
  return frame(input, LINK_PUMPFUN_LINES);
}

export function buildMessageFor(purpose: NoncePurpose, input: SignMessageInput): string {
  return purpose === "link_pumpfun" ? buildLinkMessage(input) : buildSignMessage(input);
}

/** Server-side check: the message the client claims to have signed must equal the rebuilt one. */
export function messageMatches(expected: SignMessageInput, received: string): boolean {
  return buildSignMessage(expected) === received;
}
