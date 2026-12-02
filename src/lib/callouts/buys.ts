/**
 * Buy detection from one EVM transaction receipt (owner decisions 2026-11-09 / 2026-11-14: a buy from a linked wallet
 * = an UP call). Pure and unit-tested, including two real mainnet receipts (tests/fixtures/rpc/).
 *
 * A buy by `owner` in a transaction:
 *   1. the transaction succeeded;
 *   2. only ERC-20 `Transfer` logs count (3 topics, 32-byte amount). ERC-721 uses the same event with 4 topics;
 *   3. the owner's NET balance of a non-quote token went UP (in minus out, over the whole receipt);
 *   4. the owner PAID: its net balance of a quote token (WHYPE, USDC, KNTQ on Elysium) went DOWN, or the owner sent
 *      the transaction itself with the native coin (HYPE on Elysium; `tx.value > 0`). Nobody can move a wallet's quote tokens without its approval, so the
 *      quote branch does not need `tx.from`; the native branch does (Uniswap v4 pools take native HYPE, no WHYPE log);
 *   5. the token is not a quote token ($FADE and the blocklist are checked later, in decide.ts).
 * Airdrops and transfers from other people have no payment and are ignored.
 *
 * Known limits [ASUMSI]: the native coin paid from a contract account (smart wallets) is invisible in logs → missed; a
 * token-to-token swap without a quote leg (e.g. paid with a look-alike WHYPE) → missed; fee-on-transfer tokens may
 * log more than the wallet received; rebasing is not visible; a payable airdrop claim (`value > 0`) looks like a buy
 * and is only stopped by MIN_BUY_USD and the liquidity rule.
 */
import type { ExternalCallout } from "@/lib/callouts/types";

/** keccak256("Transfer(address,address,uint256)"). */
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export interface ReceiptLogLike {
  address: string;
  topics: readonly string[];
  data: string;
}

/** Subset of a transaction receipt (viem's formatted receipt or the raw RPC JSON). */
export interface ReceiptLike {
  transactionHash: string;
  from: string;
  /** viem: "success" | "reverted"; raw RPC: "0x1" | "0x0". */
  status: string;
  logs: readonly ReceiptLogLike[];
}

export interface BuyLeg {
  /** Token bought, lowercase. */
  token: string;
  /** Net amount received, raw units (> 0). */
  amountRaw: bigint;
}

const lower = (s: string): string => s.trim().toLowerCase();
/** 32-byte topic → lowercase 20-byte address; null when the padding is not zero. */
function topicAddress(topic: string | undefined): string | null {
  if (typeof topic !== "string" || !/^0x0{24}[0-9a-fA-F]{40}$/.test(topic)) return null;
  return `0x${topic.slice(26).toLowerCase()}`;
}

export function receiptSucceeded(r: Pick<ReceiptLike, "status">): boolean {
  return r.status === "success" || r.status === "0x1";
}

/** Net ERC-20 balance change of `owner` per token contract over one receipt (lowercase keys). Pure. */
export function netTokenDeltas(receipt: Pick<ReceiptLike, "logs">, owner: string): Map<string, bigint> {
  const me = lower(owner);
  const out = new Map<string, bigint>();
  for (const log of receipt.logs) {
    if (log.topics.length !== 3 || lower(log.topics[0] ?? "") !== TRANSFER_TOPIC) continue;
    if (!/^0x[0-9a-fA-F]{64}$/.test(log.data)) continue;
    const from = topicAddress(log.topics[1]);
    const to = topicAddress(log.topics[2]);
    if (from === null || to === null || from === to) continue;
    const amount = BigInt(log.data);
    if (amount === 0n) continue;
    const token = lower(log.address);
    if (to === me) out.set(token, (out.get(token) ?? 0n) + amount);
    if (from === me) out.set(token, (out.get(token) ?? 0n) - amount);
  }
  return out;
}

interface Split {
  bought: BuyLeg[];
  paidQuote: boolean;
}

function split(receipt: ReceiptLike, owner: string, quoteTokens: ReadonlySet<string>): Split {
  const bought: BuyLeg[] = [];
  let paidQuote = false;
  for (const [token, delta] of netTokenDeltas(receipt, owner)) {
    if (quoteTokens.has(token)) {
      if (delta < 0n) paidQuote = true;
    } else if (delta > 0n) bought.push({ token, amountRaw: delta });
  }
  return { bought, paidQuote };
}

/**
 * True when `tx.value` decides the outcome: the owner received a non-quote token, paid no quote token, and sent the
 * transaction itself. The adapter fetches the transaction only then (saves one RPC call per candidate). Pure.
 */
export function needsTxValue(receipt: ReceiptLike, owner: string, quoteTokens: ReadonlySet<string>): boolean {
  if (!receiptSucceeded(receipt)) return false;
  const s = split(receipt, owner, quoteTokens);
  return s.bought.length > 0 && !s.paidQuote && lower(receipt.from) === lower(owner);
}

/** Buys made by `owner` in this receipt. `valueWei` = tx.value when known (null = not fetched, treated as 0). Pure. */
export function detectBuys(receipt: ReceiptLike, owner: string, quoteTokens: ReadonlySet<string>, valueWei: bigint | null = null): BuyLeg[] {
  if (!receiptSucceeded(receipt)) return [];
  const s = split(receipt, owner, quoteTokens);
  if (s.bought.length === 0) return [];
  const paidEth = lower(receipt.from) === lower(owner) && valueWei !== null && valueWei > 0n;
  return s.paidQuote || paidEth ? s.bought : [];
}

/** One buy leg → call candidate. `ref = txHash:token` (lowercase); `amount` in token units for the MIN_BUY_USD check. Pure. */
export function buyToCallout(leg: BuyLeg, ctx: { txHash: string; owner: string; postedAt: Date; decimals: number }): ExternalCallout {
  if (!Number.isInteger(ctx.decimals) || ctx.decimals < 0 || ctx.decimals > 36) throw new RangeError("invalid decimals");
  const token = lower(leg.token);
  return {
    ref: `${lower(ctx.txHash)}:${token}`,
    wallet: lower(ctx.owner),
    token,
    postedAt: ctx.postedAt,
    amount: Number(leg.amountRaw) / 10 ** ctx.decimals,
  };
}

/** A transaction that moved a token to at least one linked wallet (step 1 of the RPC scan). */
export interface CandidateTx {
  hash: string;
  block: bigint;
  owners: ReadonlySet<string>;
}

/**
 * Which candidate transactions to inspect this run (receipts are the expensive part). Round-robin per linked wallet,
 * newest first: round 1 takes each wallet's newest transaction, round 2 the next one, … up to `perWallet` rounds, and
 * at most `maxTx` overall. Elysium (2026-12-03) has bot wallets with ≈20,000 transfers per hour; with a plain global
 * "newest 100" cap, ONE such linked wallet would starve every other wallet. A transaction shared by several wallets is
 * inspected once. Pure.
 */
export function pickCandidates(list: readonly CandidateTx[], maxTx: number, perWallet: number): CandidateTx[] {
  const newestFirst = [...list].sort((a, b) => (a.block === b.block ? (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0) : a.block > b.block ? -1 : 1));
  const byOwner = new Map<string, CandidateTx[]>();
  for (const c of newestFirst) {
    for (const o of c.owners) {
      const q = byOwner.get(o);
      if (q) q.push(c);
      else byOwner.set(o, [c]);
    }
  }
  const picked: CandidateTx[] = [];
  const taken = new Set<string>();
  for (let round = 0; round < perWallet && picked.length < maxTx; round++) {
    let any = false;
    for (const q of byOwner.values()) {
      if (picked.length >= maxTx) break;
      const c = q[round];
      if (!c) continue;
      any = true;
      if (taken.has(c.hash)) continue;
      taken.add(c.hash);
      picked.push(c);
    }
    if (!any) break;
  }
  return picked;
}
