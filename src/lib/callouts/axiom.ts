/**
 * Axiom callout source (Plan A, docs/PLAN-CALLOUT-IMPORT.md §4, Langkah 2).
 *
 * NOT BUILT YET: the request shapes (callout endpoint, refresh endpoint, response fields) come from the owner's
 * DevTools capture with a dedicated, unfunded Axiom account (Langkah 0) and must pass the server gate (Langkah 3,
 * workflow `axiom-spike`). Until then enabling CALLOUT_SOURCES=axiom makes the import job fail loudly with
 * `axiom_not_ready` instead of guessing endpoints.
 *
 * Hard lines: legitimate session cookies and standard headers only. No Cloudflare challenge solving, no browser
 * automation, no TLS impersonation, no spoofed Origin/Referer. If the API refuses that, Plan A stops (Plan B).
 */
import "server-only";
import type { CalloutSource } from "@/lib/callouts/types";

export class AxiomNotReadyError extends Error {
  constructor() {
    super("axiom_not_ready: the Axiom adapter is built after the Phase 0 capture (docs/PLAN-CALLOUT-IMPORT.md)");
    this.name = "AxiomNotReadyError";
  }
}

export function createAxiomSource(): CalloutSource {
  return {
    name: "axiom",
    async fetch() {
      throw new AxiomNotReadyError();
    },
  };
}
