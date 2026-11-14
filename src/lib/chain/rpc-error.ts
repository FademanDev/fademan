/**
 * RPC errors that are safe to persist or log. viem's HTTP errors embed the request URL in `message`, and
 * CHAIN_RPC_URL may carry a provider API key. Errors from the chain adapters end up in publicly readable places
 * (`calls.settle_error` is selectable by anon and sent over Realtime; `job_runs.error`; logs), so every adapter
 * (chain/rpc.ts, chain/payout-rpc.ts, callouts/rpc.ts) rethrows through here. Pure and unit-tested.
 */
import { errorText } from "@/lib/payout";

/** Strings to redact for an RPC URL: the URL itself and its form without a trailing slash. */
export function rpcUrlSecrets(rpcUrl: string): string[] {
  const t = rpcUrl.trim();
  const noSlash = t.replace(/\/+$/, "");
  return noSlash === t ? [t] : [t, noSlash];
}

/** `label: <short message>` with the RPC URL redacted. The original error is not attached (its message holds the URL). */
export function safeRpcError(err: unknown, rpcUrl: string, label: string): Error {
  return new Error(`${label}: ${errorText(err, rpcUrlSecrets(rpcUrl))}`);
}
