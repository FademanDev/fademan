/**
 * Client-safe environment values. Only NEXT_PUBLIC_* names may appear here;
 * Next.js inlines them at build time, so each must be referenced statically.
 * There are no fallback values: an unset variable is reported as "" / null and the UI
 * renders its empty state (e.g. "Contract address to be announced at launch" for the CA box, a disabled
 * Connect button when the chain id is missing).
 */
export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  appUrl: string;
  /** "" while the $FADE ERC-20 address is undecided (TODO(decision): T2). Lowercase when set. */
  fadeToken: string;
  /** Target chain id (46630 testnet | 4663 mainnet); null when unset or not numeric. */
  chainId: number | null;
  /** WalletConnect Cloud project id; "" hides the WalletConnect connector. */
  walletConnectProjectId: string;
}

function text(value: string | undefined): string {
  return value === undefined ? "" : value.trim();
}

function chainId(value: string | undefined): number | null {
  const t = text(value);
  return /^[1-9][0-9]{0,9}$/.test(t) ? Number(t) : null;
}

export function getPublicEnv(): PublicEnv {
  return {
    supabaseUrl: text(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: text(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    appUrl: text(process.env.NEXT_PUBLIC_APP_URL),
    fadeToken: text(process.env.NEXT_PUBLIC_FADE_TOKEN).toLowerCase(),
    chainId: chainId(process.env.NEXT_PUBLIC_CHAIN_ID),
    walletConnectProjectId: text(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID),
  };
}
