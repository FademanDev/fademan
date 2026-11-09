/**
 * SPL payout from the dispenser keypair with a blockhash-bound state machine (PRD F7, ARCHITECTURE §6.6, ADR-19).
 *
 * Invariant: a `daily_results` row never has two transactions that could both land. A Solana transaction carries a
 * recent blockhash and is valid only until `lastValidBlockHeight`. Order per attempt: sign locally → persist `sent`
 * (signature, raw, lastValidBlockHeight) → broadcast. While the blockhash is valid, only the IDENTICAL raw transaction
 * is re-broadcast (same signature). A new transaction is built only after the old one is provably dead: it landed
 * with an error (`reverted`) or the cluster passed its lastValidBlockHeight and the signature is unknown (`expired`).
 * `confirmed` only after a confirmed/finalized status without error. No fake signatures, decimals from the mint.
 *
 * The chain is abstracted (`PayoutChain`) so the machine is unit-tested with a fake; the real implementation
 * (web3.js + spl-token) lives in src/lib/chain/payout-solana.ts and is only built when PAYOUT_MODE ≠ dry_run.
 */
import { PAYOUT_MAX_ATTEMPTS } from "@/lib/rules";
import { rawAmount } from "@/lib/distribution";
import type { PayoutFailKind, PayoutStatus } from "@/types/domain";

export interface PayoutRow {
  day: string;
  address: string;
  amount: number;
  payout_status: PayoutStatus;
  /** Transaction signature (base58). */
  tx_hash: string | null;
  /** Signed transaction, base64. Re-broadcast verbatim while its blockhash is valid. */
  tx_raw: string | null;
  last_valid_block_height: number | null;
  sent_at: string | null;
  attempts: number;
  fail_kind: PayoutFailKind | null;
}

export type SignatureState = "success" | "failed" | "pending" | "not_found";

/** Minimal chain surface used by the payout logic. */
export interface PayoutChain {
  /** Dispenser public key (base58). */
  readonly dispenser: string;
  getMintDecimals(mint: string): Promise<number>;
  /** Build (create recipient ATA idempotently + transferChecked) with a fresh blockhash and sign locally. No broadcast. */
  signTransfer(args: { mint: string; to: string; amountRaw: bigint }): Promise<{ signature: string; raw: string; lastValidBlockHeight: number }>;
  /** Send the raw transaction. Re-sending an already-processed raw must resolve with its signature (non-fatal). */
  broadcast(raw: string): Promise<string>;
  /** Status with history search: confirmed/finalized without error = success. */
  getStatus(signature: string): Promise<SignatureState>;
  /** Current block height (commitment `confirmed`). */
  getBlockHeight(): Promise<number>;
}

export type PayoutUpdate =
  | { payout_status: "sent"; tx_hash: string; tx_raw: string; last_valid_block_height: number; sent_at: string; attempts: number; last_error: string | null; fail_kind: null }
  | { payout_status: "confirmed"; paid_at: string; last_error: null }
  | { payout_status: "failed"; fail_kind: PayoutFailKind; attempts: number; last_error: string }
  /** retry: the previous transaction is provably dead, everything cleared, a new one is built next run */
  | { payout_status: "pending"; tx_hash: null; tx_raw: null; last_valid_block_height: null; sent_at: null; fail_kind: null; last_error: null };

export class PayoutRaceError extends Error {
  constructor(message = "another run owns this payout row") {
    super(message);
    this.name = "PayoutRaceError";
  }
}

export interface PayoutContext {
  mint: string;
  now: Date;
  /** Conditional write: apply `update` only while the row is still in `from`. Resolves false when another run won. */
  persist(update: PayoutUpdate, from: PayoutStatus): Promise<boolean>;
}

function failed(kind: PayoutFailKind, attempts: number, last_error: string): PayoutUpdate {
  return { payout_status: "failed", fail_kind: kind, attempts, last_error };
}

/** For a `pending` row: sign, persist `sent`, then broadcast. Every state change is persisted here. */
export async function processPending(row: PayoutRow, chain: PayoutChain, ctx: PayoutContext): Promise<PayoutUpdate> {
  if (row.payout_status !== "pending") throw new Error(`processPending called on ${row.payout_status}`);

  // 1. amount in raw units (decimals from the mint, never hardcoded)
  let signed: { signature: string; raw: string; lastValidBlockHeight: number };
  try {
    const decimals = await chain.getMintDecimals(ctx.mint);
    signed = await chain.signTransfer({ mint: ctx.mint, to: row.address, amountRaw: rawAmount(row.amount, decimals) });
  } catch (err) {
    // nothing exists on chain yet
    const u = failed("send", row.attempts + 1, errorText(err));
    await ctx.persist(u, "pending");
    return u;
  }

  // 2. commit `sent` BEFORE broadcasting: signature/raw/expiry are recoverable even if we crash now
  const sent: PayoutUpdate = {
    payout_status: "sent", tx_hash: signed.signature, tx_raw: signed.raw, last_valid_block_height: signed.lastValidBlockHeight,
    sent_at: ctx.now.toISOString(), attempts: row.attempts + 1, last_error: null, fail_kind: null,
  };
  if (!(await ctx.persist(sent, "pending"))) throw new PayoutRaceError();

  // 3. broadcast; a failure here is not a payout failure (next run re-broadcasts the same raw or detects expiry)
  try {
    await chain.broadcast(signed.raw);
    return sent;
  } catch (err) {
    const u: PayoutUpdate = { ...sent, last_error: `broadcast: ${errorText(err)}` };
    await ctx.persist(u, "sent");
    return u;
  }
}

/**
 * For a `sent` row: confirm, record an on-chain failure, keep re-broadcasting the identical raw while its blockhash is
 * valid, or declare it `expired` once the cluster is past lastValidBlockHeight and the signature is still unknown.
 * Returns null while the transaction is in flight.
 */
export async function processSent(row: PayoutRow, chain: PayoutChain, ctx: PayoutContext): Promise<PayoutUpdate | null> {
  if (row.payout_status !== "sent" || !row.tx_hash || !row.tx_raw || row.last_valid_block_height === null) {
    throw new Error("processSent requires a sent row with tx_hash, tx_raw and last_valid_block_height");
  }
  const fromState = (s: SignatureState): PayoutUpdate | null => {
    if (s === "success") return { payout_status: "confirmed", paid_at: ctx.now.toISOString(), last_error: null };
    if (s === "failed") return failed("reverted", row.attempts, "landed with an error: fee spent, no transfer");
    return null;
  };

  const decide = async (): Promise<PayoutUpdate | null> => {
    const state = await chain.getStatus(row.tx_hash as string);
    const known = fromState(state);
    if (known) return known;
    if (state === "pending") return null; // seen by the cluster, not yet confirmed

    // not_found: still valid → re-broadcast the identical raw; past expiry → look once more, then it is dead
    const height = await chain.getBlockHeight();
    if (height <= (row.last_valid_block_height as number)) {
      try {
        await chain.broadcast(row.tx_raw as string);
      } catch {
        /* the next run retries the same raw; nothing to persist */
      }
      return null;
    }
    const again = await chain.getStatus(row.tx_hash as string);
    const late = fromState(again);
    if (late) return late;
    if (again === "pending") return null;
    return failed("expired", row.attempts, `blockhash expired at height ${row.last_valid_block_height} without the transaction landing`);
  };

  const update = await decide();
  if (update) await ctx.persist(update, "sent");
  return update;
}

/** Retry gate for `failed` rows (00:35 run). Every Solana fail kind is provably dead, so a new transaction is safe. Pure. */
export function retryUpdate(row: PayoutRow, maxAttempts: number = PAYOUT_MAX_ATTEMPTS): PayoutUpdate | null {
  if (row.payout_status !== "failed" || row.attempts >= maxAttempts) return null;
  if (row.fail_kind !== "send" && row.fail_kind !== "reverted" && row.fail_kind !== "expired") return null;
  return { payout_status: "pending", tx_hash: null, tx_raw: null, last_valid_block_height: null, sent_at: null, fail_kind: null, last_error: null };
}

const HEX64_RE = /\b(?:0x)?[0-9a-fA-F]{64}\b/g;
/** JSON Web Tokens. */
const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
/** Long base58 strings (a 64-byte secret key is ~88 chars). Signatures are redacted too; they live in tx_hash anyway. */
const BASE58_LONG_RE = /\b[1-9A-HJ-NP-Za-km-z]{80,}\b/g;
/** JSON byte arrays (a secret key exported as [12,34,...]). */
const BYTE_ARRAY_RE = /\[\s*\d{1,3}(?:\s*,\s*\d{1,3}){31,}\s*\]/g;

/** Error text safe for the database: secrets redacted, 500 chars max. */
export function errorText(err: unknown, secrets: readonly string[] = []): string {
  let msg = err instanceof Error ? err.message : String(err);
  for (const s of secrets) {
    if (s) msg = msg.split(s).join("[redacted]");
  }
  return msg.replace(BYTE_ARRAY_RE, "[redacted]").replace(HEX64_RE, "[redacted]").replace(JWT_RE, "[redacted]").replace(BASE58_LONG_RE, "[redacted]").slice(0, 500);
}
