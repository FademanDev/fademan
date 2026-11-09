/**
 * Client-safe environment values. Only NEXT_PUBLIC_* names may appear here;
 * Next.js inlines them at build time, so each must be referenced statically.
 * There are no fallback values: an unset variable is reported as "" (or null) and the UI
 * renders its empty state (e.g. "Contract address to be announced at launch" for the CA box).
 */
import type { SolanaCluster } from "@/lib/env-types";

export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  appUrl: string;
  /** $FADE mint (base58); "" while the CA is not announced (pre-launch). */
  fadeMint: string;
  /** Target cluster; null when unset or unknown (wallet connect stays usable, explorer links are hidden). */
  solanaCluster: SolanaCluster | null;
}

function text(value: string | undefined): string {
  return value === undefined ? "" : value.trim();
}

function cluster(value: string): SolanaCluster | null {
  return value === "mainnet-beta" || value === "devnet" ? value : null;
}

export function getPublicEnv(): PublicEnv {
  return {
    supabaseUrl: text(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: text(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    appUrl: text(process.env.NEXT_PUBLIC_APP_URL),
    fadeMint: text(process.env.NEXT_PUBLIC_FADE_MINT),
    solanaCluster: cluster(text(process.env.NEXT_PUBLIC_SOLANA_CLUSTER)),
  };
}
