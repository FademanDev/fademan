/**
 * Sign-in / link messages in the exact Sign-In With Solana (SIWS) text format. Phantom treats any message containing
 * "wants you to sign in with your Solana account" as SIWS and hard-blocks it ("cannot be shown due to invalid
 * formatting") unless it follows the spec, so the layout mirrors @solana/wallet-standard-util `createSignInMessageText`:
 *
 *   <domain> wants you to sign in with your Solana account:
 *   <address>
 *
 *   <statement: one ASCII line>
 *
 *   URI: <uri>
 *   Version: 1
 *   Chain ID: <mainnet|devnet>
 *   Nonce: <nonce>
 *   Issued At: <ISO-8601>
 *
 * The first line carries the bare DOMAIN (host[:port]) of NEXT_PUBLIC_APP_URL, which Phantom checks against the page
 * origin (anti-phishing); owner copy exception 2026-11-10 (template said "FADEMAN wants you…"). The server REBUILDS
 * this text from stored data and compares it byte-for-byte with what the client signed. Pure, client-safe.
 */
import type { NoncePurpose } from "@/types/domain";

/** Login statement [ASUMSI]. Single line, ASCII (SIWS). */
export const STATEMENT = "Sign in to FADEMAN. No transaction, no approval.";
/** Link statement: template lines 399-400 joined into one line (SIWS allows one statement line). */
export const LINK_STATEMENT = "Link this wallet's pump.fun callouts to FADEMAN. Only callouts posted after this signature count.";
export const SIWS_VERSION = "1";

export interface SignMessageInput {
  /** base58 address, exactly as connected. */
  address: string;
  /** App origin, e.g. https://thefademan.lol (from NEXT_PUBLIC_APP_URL). */
  uri: string;
  /** Target cluster (NEXT_PUBLIC_SOLANA_CLUSTER): "mainnet-beta" | "devnet". */
  cluster: string;
  nonce: string;
  /** ISO-8601 UTC, exactly as stored in auth_nonces.issued_at. */
  issuedAt: string;
}

/** Bare domain (host[:port]) of the app origin, as SIWS and Phantom expect on the first line. */
export function siwsDomain(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return uri.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
}

/** SIWS chain id for a cluster: mainnet-beta → "mainnet", devnet → "devnet". */
export function siwsChainId(cluster: string): string {
  return cluster === "mainnet-beta" ? "mainnet" : cluster;
}

export function signInHeader(uri: string): string {
  return `${siwsDomain(uri)} wants you to sign in with your Solana account:`;
}

function frame(input: SignMessageInput, statement: string): string {
  return [
    signInHeader(input.uri),
    input.address,
    "",
    statement,
    "",
    `URI: ${input.uri}`,
    `Version: ${SIWS_VERSION}`,
    `Chain ID: ${siwsChainId(input.cluster)}`,
    `Nonce: ${input.nonce}`,
    `Issued At: ${input.issuedAt}`,
  ].join("\n");
}

export function buildSignMessage(input: SignMessageInput): string {
  return frame(input, STATEMENT);
}

/** Message signed to link callouts and buys (purpose `link_pumpfun`). */
export function buildLinkMessage(input: SignMessageInput): string {
  return frame(input, LINK_STATEMENT);
}

export function buildMessageFor(purpose: NoncePurpose, input: SignMessageInput): string {
  return purpose === "link_pumpfun" ? buildLinkMessage(input) : buildSignMessage(input);
}

/** Server-side check: the message the client claims to have signed must equal the rebuilt one. */
export function messageMatches(expected: SignMessageInput, received: string): boolean {
  return buildSignMessage(expected) === received;
}
