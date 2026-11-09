/**
 * Deterministic outside-call source for local QA (CALLOUT_SOURCES=mock, refused in production by env.ts).
 * Every linked wallet "buys" one of a few fixed mock mints per IMPORT_INTERVAL_MIN slot, worth more than MIN_BUY_USD
 * at mock prices. Pairs with PRICE_PROVIDER=mock, which prices any mint. No network.
 */
import { IMPORT_INTERVAL_MIN } from "@/lib/rules";
import type { CalloutSource, ExternalCallout, FetchCalloutsInput } from "@/lib/callouts/types";

/** Valid base58 public keys (32 bytes) used only as mock mints. */
export const MOCK_CALLOUT_TOKENS: readonly { token: string; symbol: string }[] = [
  { token: "BsxUk14ymg6h28bC6EYbVXoP17J1xsAnxNHtQa8v32J3", symbol: "MOCKA" },
  { token: "D2aWB7z9pk9YPfqpWK6DSQvM9osSQwqjTJd3Q2u6jgn4", symbol: "MOCKB" },
  { token: "EBCXcEuKspCPmD6SvPdqPJ3KJWSrs2WfxExCPVfHSMG5", symbol: "MOCKC" },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function mockCalloutsFor(input: FetchCalloutsInput): ExternalCallout[] {
  const slotMs = IMPORT_INTERVAL_MIN * 60_000;
  const slot = Math.floor(input.now.getTime() / slotMs);
  const postedAt = new Date(slot * slotMs);
  if (postedAt.getTime() < input.since.getTime()) return [];
  return input.wallets.map((wallet) => {
    const pick = MOCK_CALLOUT_TOKENS[hash(`${wallet}:${slot}`) % MOCK_CALLOUT_TOKENS.length];
    // 500M tokens = mc / 2 at mock prices (1B supply): always well above MIN_BUY_USD
    return { ref: `mock:${wallet}:${slot}`, wallet, token: pick.token, postedAt, symbolHint: pick.symbol, amount: 500_000_000 };
  });
}

export const mockCalloutSource: CalloutSource = {
  name: "mock",
  async fetch(input) {
    return mockCalloutsFor(input);
  },
};
