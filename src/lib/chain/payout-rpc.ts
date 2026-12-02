/**
 * viem implementation of PayoutChain for Elysium. Built only when PAYOUT_MODE is testnet/mainnet.
 * Signs locally and exposes broadcast separately so payout.ts can persist before sending.
 * Never logs or returns the private key; thrown errors never carry the RPC URL (chain/rpc-error.ts).
 */
import "server-only";
import {
  createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, keccak256, TransactionReceiptNotFoundError,
  type Address, type Hex, type Transport,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { chainFor } from "@/lib/chain/chains";
import { safeRpcError } from "@/lib/chain/rpc-error";
import type { PayoutChain } from "@/lib/payout";

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;
const NON_FATAL_BROADCAST_RE = /already known|already imported|nonce too low|ALREADY_EXISTS|replacement transaction underpriced/i;

/** Validates the dispenser key format. The error never includes the value. */
export function parseDispenserKey(secret: string): Hex {
  const t = secret.trim();
  if (!PRIVATE_KEY_RE.test(t)) throw new Error("dispenser key must be 0x + 64 hex");
  return t as Hex;
}

/** `transport` may be injected by tests (e.g. a custom EIP-1193 mock); production uses http(rpcUrl). */
export function createEvmPayoutChain(args: { rpcUrl: string; chainId: number; privateKey: Hex }, transport?: Transport): PayoutChain {
  const chain = chainFor(args.chainId);
  const account = privateKeyToAccount(args.privateKey);
  const t = transport ?? http(args.rpcUrl);
  const publicClient = createPublicClient({ chain, transport: t });
  const walletClient = createWalletClient({ account, chain, transport: t });
  const safe = (err: unknown, label: string): Error => safeRpcError(err, args.rpcUrl, label);

  return {
    dispenser: account.address.toLowerCase() as Address,
    async getDecimals(token) {
      try {
        return await publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" });
      } catch (err) {
        throw safe(err, "payout decimals");
      }
    },
    async getNonce(tag) {
      try {
        return await publicClient.getTransactionCount({ address: account.address, blockTag: tag });
      } catch (err) {
        throw safe(err, "payout nonce");
      }
    },
    async signTransfer({ token, to, amountRaw, nonce }) {
      let balance: bigint;
      try {
        balance = await publicClient.getBalance({ address: account.address });
      } catch (err) {
        throw safe(err, "payout gas check");
      }
      if (balance === 0n) throw new Error(`dispenser has no gas (${chain.nativeCurrency.symbol} balance is 0)`); // [ASUMSI] preflight
      try {
        const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amountRaw] });
        const request = await walletClient.prepareTransactionRequest({ to: token, data, nonce });
        const raw = await walletClient.signTransaction(request);
        return { hash: keccak256(raw), raw };
      } catch (err) {
        throw safe(err, "payout sign");
      }
    },
    async broadcast(raw) {
      try {
        return await publicClient.sendRawTransaction({ serializedTransaction: raw });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (NON_FATAL_BROADCAST_RE.test(msg)) return keccak256(raw);
        throw safe(err, "payout broadcast");
      }
    },
    async getReceipt(hash) {
      try {
        const r = await publicClient.getTransactionReceipt({ hash });
        return r.status === "success" ? "success" : "reverted";
      } catch (err) {
        if (err instanceof TransactionReceiptNotFoundError) return "pending";
        throw safe(err, "payout receipt");
      }
    },
  };
}
