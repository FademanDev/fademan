/** Env enumerations shared by pure modules and src/lib/env.ts (which must stay server-only). Solana edition (2026-11-09). */
export type PayoutMode = "dry_run" | "devnet" | "mainnet";
/** `mock` = no RPC (local QA); `helius` = Helius RPC (balances, mint decimals, transfers, wallet history). */
export type SolanaProvider = "mock" | "helius";
/** Solana cluster the app targets (NEXT_PUBLIC_SOLANA_CLUSTER). */
export type SolanaCluster = "mainnet-beta" | "devnet";
export type PriceProvider = "mock" | "dexscreener";
export type NewsletterProvider = "noop" | "buttondown" | "beehiiv" | "mailchimp";
/**
 * Outside call sources (F6, owner decisions 2026-11-09): `helius` = buys from linked wallets read through Helius
 * (calls.source = 'onchain'); `pumpfun` = pump.fun callouts (dormant: the pump.fun API answers a Cloudflare challenge
 * to non-browser clients); `mock` = deterministic local source, refused in production.
 */
export type CalloutSourceName = "mock" | "helius" | "pumpfun";
