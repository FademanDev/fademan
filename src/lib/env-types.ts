/** Env enumerations shared by pure modules and src/lib/env.ts (which must stay server-only). */
export type PayoutMode = "dry_run" | "devnet" | "mainnet";
export type SolanaProvider = "mock" | "helius";
export type PriceProvider = "mock" | "solana-tracker";
export type NewsletterProvider = "noop" | "buttondown" | "beehiiv" | "mailchimp";
