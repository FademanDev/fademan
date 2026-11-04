/** Service-role Supabase client. SERVER ONLY. Never import from a client component. */
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";

let client: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (client === null) {
    const env = getEnv();
    client = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-fademan": "server" } },
    });
  }
  return client;
}

/** Unwrap a PostgREST result or throw. */
export function must<T>(res: { data: T | null; error: { message: string; code?: string } | null }, context: string): T {
  if (res.error) throw new Error(`${context}: ${res.error.message}`);
  if (res.data === null) throw new Error(`${context}: no data`);
  return res.data;
}
