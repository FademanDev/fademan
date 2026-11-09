/**
 * Buy detection from one parsed Solana transaction (owner decision 2026-11-09: a buy from a linked wallet = an UP call).
 * Pure and unit-tested. A buy is: the wallet SIGNED the transaction (no airdrops or transfers from others), the
 * transaction succeeded, the wallet's balance of a non-quote mint went UP, and in the same transaction the wallet
 * paid with SOL or a stablecoin (its SOL beyond the fee, or a quote mint, went DOWN). Works for any DEX or bonding curve
 * because it only reads balance changes.
 */
import type { ExternalCallout } from "@/lib/callouts/types";

/** Quote mints: paying with these is what makes a token increase a buy. Mint identifiers, not URLs or secrets. */
export const QUOTE_MINTS: ReadonlySet<string> = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY2zTV1aEbFiKaS", // USDT
]);

interface KeyLike {
  pubkey: string | { toBase58(): string };
  signer?: boolean;
}
interface TokenBalanceLike {
  accountIndex: number;
  mint: string;
  owner?: string | null;
  uiTokenAmount: { amount: string; decimals: number };
}
/** Subset of a `jsonParsed` transaction (web3.js ParsedTransactionWithMeta or the raw RPC JSON). */
export interface ParsedTxLike {
  blockTime?: number | null;
  transaction: { signatures: string[]; message: { accountKeys: KeyLike[] } };
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalanceLike[] | null;
    postTokenBalances?: TokenBalanceLike[] | null;
  } | null;
}

const keyOf = (k: KeyLike): string => (typeof k.pubkey === "string" ? k.pubkey : k.pubkey.toBase58());

/** Raw token balance per mint owned by `owner` in one balance list. */
function ownedByMint(list: TokenBalanceLike[] | null | undefined, owner: string): Map<string, { raw: bigint; decimals: number }> {
  const out = new Map<string, { raw: bigint; decimals: number }>();
  for (const b of list ?? []) {
    if (b.owner !== owner || !/^\d+$/.test(b.uiTokenAmount.amount)) continue;
    const prev = out.get(b.mint);
    const raw = BigInt(b.uiTokenAmount.amount);
    out.set(b.mint, { raw: (prev?.raw ?? 0n) + raw, decimals: b.uiTokenAmount.decimals });
  }
  return out;
}

/** Buys made by `owner` in `tx`, as call candidates (`ref = signature:mint`, amount in token units). */
export function detectBuys(tx: ParsedTxLike, owner: string): ExternalCallout[] {
  const meta = tx.meta;
  const signature = tx.transaction.signatures[0];
  if (!meta || meta.err !== null || !signature || typeof tx.blockTime !== "number") return [];

  const keys = tx.transaction.message.accountKeys;
  const idx = keys.findIndex((k) => keyOf(k) === owner);
  if (idx < 0 || keys[idx].signer !== true) return [];

  const pre = ownedByMint(meta.preTokenBalances, owner);
  const post = ownedByMint(meta.postTokenBalances, owner);

  // Paid with SOL: native balance fell by more than the fee (fee is paid by the first signer only).
  const lamportsDelta = BigInt(meta.postBalances[idx] ?? 0) - BigInt(meta.preBalances[idx] ?? 0);
  const feeShare = idx === 0 ? BigInt(meta.fee) : 0n;
  const paidSol = lamportsDelta + feeShare < 0n;
  let paidQuote = false;
  for (const mint of QUOTE_MINTS) {
    const d = (post.get(mint)?.raw ?? 0n) - (pre.get(mint)?.raw ?? 0n);
    if (d < 0n) paidQuote = true;
  }
  if (!paidSol && !paidQuote) return [];

  const out: ExternalCallout[] = [];
  const postedAt = new Date(tx.blockTime * 1000);
  for (const [mint, after] of post) {
    if (QUOTE_MINTS.has(mint)) continue;
    const before = pre.get(mint)?.raw ?? 0n;
    const delta = after.raw - before;
    if (delta <= 0n) continue;
    const amount = Number(delta) / 10 ** after.decimals;
    out.push({ ref: `${signature}:${mint}`, wallet: owner, token: mint, postedAt, amount });
  }
  return out;
}
