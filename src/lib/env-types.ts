/** Env enumerations shared by pure modules and src/lib/env.ts (which must stay server-only). Elysium edition (2026-12-03; Robinhood Chain v2 2026-11-14). */
export type PayoutMode = "dry_run" | "testnet" | "mainnet";
/** `mock` = no RPC at all (local QA); `rpc` = JSON-RPC against Elysium. */
export type ChainProvider = "mock" | "rpc";
export type PriceProvider = "mock" | "dexscreener";
export type NewsletterProvider = "noop" | "buttondown" | "beehiiv" | "mailchimp";
/**
 * Outside call sources (F6, owner decision 2026-11-14): `rpc` = buys from linked wallets read from the chain RPC
 * (ERC-20 Transfer logs, calls.source = 'onchain'); `mock` = deterministic local source, refused in production.
 */
export type CalloutSourceName = "mock" | "rpc";
/**
 * Automatic Call Desk token list sources (TOKEN_LIST_SOURCES, docs/PLAN-AUTO-TOKEN-LIST.md):
 * `dexscreener` = trending metas, pairs on this chain; `activity` = tokens players called/bought recently.
 */
export type TokenListSourceName = "dexscreener" | "activity";
