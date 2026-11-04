/**
 * Client-safe environment values. Only NEXT_PUBLIC_* names may appear here;
 * Next.js inlines them at build time, so each must be referenced statically.
 * There are no fallback values: an unset variable is reported as "" and the UI
 * renders its empty state (e.g. "Announced at launch" for the CA box).
 */
export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  appUrl: string;
  /** "" while the mint/CA is undecided (TODO(decision): T2). */
  fadeMint: string;
}

function text(value: string | undefined): string {
  return value === undefined ? "" : value.trim();
}

export function getPublicEnv(): PublicEnv {
  return {
    supabaseUrl: text(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: text(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    appUrl: text(process.env.NEXT_PUBLIC_APP_URL),
    fadeMint: text(process.env.NEXT_PUBLIC_FADE_MINT),
  };
}
