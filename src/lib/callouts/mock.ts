/**
 * Deterministic callout source for local QA (CALLOUT_SOURCES=mock, refused in production by env.ts).
 * Every linked wallet "posts" one callout per IMPORT_INTERVAL_MIN slot on one of a few fixed mock tokens.
 * Pairs with PRICE_PROVIDER=mock, which prices any address. No network.
 */
import { IMPORT_INTERVAL_MIN } from "@/lib/rules";
import type { CalloutSource, ExternalCallout, FetchCalloutsInput } from "@/lib/callouts/types";

export const MOCK_CALLOUT_TOKENS: readonly { token: string; symbol: string }[] = [
  { token: "0x00000000000000000000000000000000000000c1", symbol: "MOCKA" },
  { token: "0x00000000000000000000000000000000000000c2", symbol: "MOCKB" },
  { token: "0x00000000000000000000000000000000000000c3", symbol: "MOCKC" },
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
    return { ref: `mock:${wallet}:${slot}`, wallet, token: pick.token, postedAt, symbolHint: pick.symbol };
  });
}

export const mockCalloutSource: CalloutSource = {
  name: "mock",
  async fetch(input) {
    return mockCalloutsFor(input);
  },
};
