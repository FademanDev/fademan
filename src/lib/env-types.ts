/** Env enumerations shared by pure modules and src/lib/env.ts (which must stay server-only). */
export type PayoutMode = "dry_run" | "testnet" | "mainnet";
/** `mock` = no RPC at all (Phase 4A); `rpc` = JSON-RPC against Robinhood Chain (Phase 4B+). */
export type ChainProvider = "mock" | "rpc";
export type PriceProvider = "mock" | "dexscreener";
export type NewsletterProvider = "noop" | "buttondown" | "beehiiv" | "mailchimp";
