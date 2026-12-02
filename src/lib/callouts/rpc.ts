/**
 * Buys from linked wallets read straight from the chain RPC (owner decision 2026-11-14; Helius is Solana-only).
 * Standard JSON-RPC only: `eth_getLogs` (ERC-20 Transfer logs whose recipient is a linked wallet, no contract filter),
 * `eth_getTransactionReceipt`, `eth_getTransactionByHash` (only when tx.value decides), `eth_getBlockByNumber`
 * (block time; the `blockTimestamp` field on logs is 0x0 on this chain, checked 2026-11-14). No scraping, no key needed
 * with the public RPC. The buy rule itself is pure (callouts/buys.ts). Server only; errors never carry the RPC URL.
 */
import "server-only";
import { createPublicClient, http, numberToHex, pad, type Hex, type PublicClient } from "viem";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/log";
import { chainFor } from "@/lib/chain/chains";
import { getChainReader } from "@/lib/chain";
import { quoteTokensFor } from "@/lib/chain/quote-tokens";
import { safeRpcError } from "@/lib/chain/rpc-error";
import {
  IMPORT_RPC_CHUNK_BLOCKS, IMPORT_RPC_CONCURRENCY, IMPORT_RPC_MAX_CHUNKS, IMPORT_RPC_MAX_TX, IMPORT_RPC_MAX_TX_PER_WALLET, IMPORT_RPC_MIN_CHUNK_BLOCKS,
  IMPORT_RPC_WALLETS_PER_QUERY,
} from "@/lib/rules";
import { TRANSFER_TOPIC, buyToCallout, detectBuys, needsTxValue, pickCandidates, type ReceiptLike } from "@/lib/callouts/buys";
import type { CalloutSource, ExternalCallout, FetchCalloutsInput } from "@/lib/callouts/types";

interface RawLog {
  topics: Hex[];
  transactionHash: Hex | null;
  blockNumber: Hex | null;
}

export interface RpcScanOptions {
  quoteTokens: ReadonlySet<string>;
  /** ERC-20 decimals of a token (cached by the caller); a throw skips that token. */
  decimalsOf: (token: string) => Promise<number>;
  chunkBlocks?: number;
  minChunkBlocks?: number;
  maxChunks?: number;
  walletsPerQuery?: number;
  maxTx?: number;
  maxTxPerWallet?: number;
  concurrency?: number;
}

/** RPC answers that mean "this block range / result is too large": the range is halved and retried. */
const RANGE_ERROR_RE = /block range|blocks? (are|is) allowed|spans \d+ blocks|range (is )?too (large|wide)|too many (results|logs)|response size|query returned more than|limit exceeded|exceeds? (the )?(max|limit)/i;

const errMessage = (err: unknown): string => {
  const e = err as { details?: unknown; shortMessage?: unknown; message?: unknown };
  return [e?.details, e?.shortMessage, e?.message].filter((v): v is string => typeof v === "string").join(" ");
};

/** Transfer logs to any of `wallets` in [from, to], splitting the range when the RPC refuses it. */
async function logsInRange(client: PublicClient, wallets: readonly string[], from: bigint, to: bigint, minChunk: bigint): Promise<RawLog[]> {
  const recipients = wallets.map((w) => pad(w as Hex, { size: 32 }));
  try {
    return (await client.request({
      method: "eth_getLogs",
      params: [{ fromBlock: numberToHex(from), toBlock: numberToHex(to), topics: [TRANSFER_TOPIC as Hex, null, recipients] }],
    })) as unknown as RawLog[];
  } catch (err) {
    const span = to - from + 1n;
    if (span <= minChunk || !RANGE_ERROR_RE.test(errMessage(err))) throw err;
    const mid = from + span / 2n - 1n;
    return [...(await logsInRange(client, wallets, from, mid, minChunk)), ...(await logsInRange(client, wallets, mid + 1n, to, minChunk))];
  }
}

/**
 * Scan the chain for buys by `input.wallets` since `input.since`. Walks back from the latest block in chunks until a
 * chunk starts before `since`. Exported for the live read-only check and tests with a fake client.
 */
export async function fetchBuys(client: PublicClient, input: FetchCalloutsInput, opts: RpcScanOptions): Promise<ExternalCallout[]> {
  const wallets = [...new Set(input.wallets.map((w) => w.toLowerCase()))];
  if (wallets.length === 0) return [];
  const linked = new Set(wallets);
  const chunk = BigInt(opts.chunkBlocks ?? IMPORT_RPC_CHUNK_BLOCKS);
  const minChunk = BigInt(opts.minChunkBlocks ?? IMPORT_RPC_MIN_CHUNK_BLOCKS);
  const maxChunks = opts.maxChunks ?? IMPORT_RPC_MAX_CHUNKS;
  const perQuery = opts.walletsPerQuery ?? IMPORT_RPC_WALLETS_PER_QUERY;
  const maxTx = opts.maxTx ?? IMPORT_RPC_MAX_TX;
  const perWallet = opts.maxTxPerWallet ?? IMPORT_RPC_MAX_TX_PER_WALLET;
  const concurrency = Math.max(1, opts.concurrency ?? IMPORT_RPC_CONCURRENCY);
  const sinceSec = BigInt(Math.floor(input.since.getTime() / 1000));

  const blockTime = new Map<bigint, bigint>();
  const timeOf = async (n: bigint): Promise<bigint> => {
    const hit = blockTime.get(n);
    if (hit !== undefined) return hit;
    const t = (await client.getBlock({ blockNumber: n })).timestamp;
    blockTime.set(n, t);
    return t;
  };

  // 1. candidate transactions: tx hash → block number and the linked wallets that received a token in it
  const latest = await client.getBlock({ blockTag: "latest" });
  blockTime.set(latest.number, latest.timestamp);
  const candidates = new Map<string, { block: bigint; owners: Set<string> }>();
  let to = latest.number;
  let reachedSince = false;
  for (let i = 0; i < maxChunks && to >= 0n; i++) {
    const from = to >= chunk ? to - chunk + 1n : 0n;
    for (let w = 0; w < wallets.length; w += perQuery) {
      for (const log of await logsInRange(client, wallets.slice(w, w + perQuery), from, to, minChunk)) {
        if (!log.transactionHash || !log.blockNumber || log.topics.length !== 3) continue;
        const owner = `0x${log.topics[2].slice(26).toLowerCase()}`;
        if (!linked.has(owner)) continue;
        const hash = log.transactionHash.toLowerCase();
        const c = candidates.get(hash) ?? { block: BigInt(log.blockNumber), owners: new Set<string>() };
        c.owners.add(owner);
        candidates.set(hash, c);
      }
    }
    if (from === 0n || (await timeOf(from)) < sinceSec) {
      reachedSince = true;
      break;
    }
    to = from - 1n;
  }
  if (!reachedSince) logger.warn("import_rpc.window_capped", { chunks: maxChunks, chunkBlocks: Number(chunk) });

  // 2. newest first, round-robin per linked wallet, capped (a bot-like wallet cannot starve the others)
  const picked = pickCandidates([...candidates.entries()].map(([hash, c]) => ({ hash, block: c.block, owners: c.owners })), maxTx, perWallet);
  if (picked.length < candidates.size) logger.warn("import_rpc.tx_capped", { seen: candidates.size, inspected: picked.length, limit: maxTx, perWallet });

  // 3. receipt → pure buy rule → candidates. The block time is read only for transactions that contain a buy.
  const decimals = new Map<string, Promise<number | null>>();
  const decimalsOf = (token: string): Promise<number | null> => {
    let p = decimals.get(token);
    if (!p) {
      p = opts.decimalsOf(token).catch(() => null); // not a readable ERC-20: cannot be valued, skip
      decimals.set(token, p);
    }
    return p;
  };
  const inspect = async (hash: string, c: { block: bigint; owners: Set<string> }): Promise<ExternalCallout[]> => {
    const r = await client.getTransactionReceipt({ hash: hash as Hex });
    const receipt: ReceiptLike = { transactionHash: r.transactionHash, from: r.from, status: r.status, logs: r.logs.map((l) => ({ address: l.address, topics: l.topics, data: l.data })) };
    let value: bigint | null = null;
    const found: { owner: string; token: string; amountRaw: bigint }[] = [];
    for (const owner of c.owners) {
      if (value === null && needsTxValue(receipt, owner, opts.quoteTokens)) value = (await client.getTransaction({ hash: hash as Hex })).value;
      for (const leg of detectBuys(receipt, owner, opts.quoteTokens, value)) found.push({ owner, ...leg });
    }
    if (found.length === 0) return [];
    const ts = await timeOf(c.block);
    if (ts < sinceSec) return [];
    const res: ExternalCallout[] = [];
    for (const f of found) {
      const d = await decimalsOf(f.token);
      if (d !== null) res.push(buyToCallout({ token: f.token, amountRaw: f.amountRaw }, { txHash: hash, owner: f.owner, postedAt: new Date(Number(ts) * 1000), decimals: d }));
    }
    return res;
  };
  const out: ExternalCallout[] = [];
  for (let i = 0; i < picked.length; i += concurrency) {
    const batch = await Promise.all(picked.slice(i, i + concurrency).map((c) => inspect(c.hash, { block: c.block, owners: new Set(c.owners) })));
    for (const list of batch) out.push(...list);
  }
  return out;
}

let chainChecked = false;

export function createRpcSource(): CalloutSource {
  return {
    name: "rpc",
    async fetch(input) {
      const env = getEnv();
      const rpcUrl = env.chainRpcUrl;
      if (env.chainProvider !== "rpc" || !rpcUrl) throw new Error("import rpc: CHAIN_PROVIDER=rpc with CHAIN_RPC_URL is required");
      const client = createPublicClient({ chain: chainFor(env.chainId), transport: http(rpcUrl) });
      try {
        if (!chainChecked) {
          const actual = await client.getChainId();
          if (actual !== env.chainId) throw new Error(`RPC answers chain id ${actual}, expected ${env.chainId}`);
          chainChecked = true;
        }
        const reader = getChainReader();
        return await fetchBuys(client, input, { quoteTokens: quoteTokensFor(env.chainId), decimalsOf: (token) => reader.getTokenDecimals(token as Hex) });
      } catch (err) {
        throw safeRpcError(err, rpcUrl, "import rpc");
      }
    },
  };
}
