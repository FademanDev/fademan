/** Outside call source registry: env CALLOUT_SOURCES → adapters and the calls.source value each writes. Server only. */
import "server-only";
import type { CalloutSourceName } from "@/lib/env-types";
import type { CallSource } from "@/types/domain";
import type { CalloutSource } from "@/lib/callouts/types";
import { mockCalloutSource } from "@/lib/callouts/mock";
import { createRpcSource } from "@/lib/callouts/rpc";

/** calls.source per adapter. The mock source stands in for on-chain buys in local QA. */
export const CALL_SOURCE_FOR: Readonly<Record<CalloutSourceName, Exclude<CallSource, "desk">>> = { mock: "onchain", rpc: "onchain" };

export function getCalloutSource(name: CalloutSourceName): CalloutSource {
  return name === "mock" ? mockCalloutSource : createRpcSource();
}
