/** Callout source registry: env CALLOUT_SOURCES → adapters. Server only. */
import "server-only";
import type { CalloutSourceName } from "@/lib/env-types";
import type { CalloutSource } from "@/lib/callouts/types";
import { mockCalloutSource } from "@/lib/callouts/mock";
import { createAxiomSource } from "@/lib/callouts/axiom";

/** calls.source value for each outside source. The mock source stands in for Axiom in local QA. */
export const CALL_SOURCE_FOR: Readonly<Record<CalloutSourceName, "axiom">> = { mock: "axiom", axiom: "axiom" };

export function getCalloutSource(name: CalloutSourceName): CalloutSource {
  return name === "mock" ? mockCalloutSource : createAxiomSource();
}
