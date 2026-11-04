"use client";
/** Browser Supabase client with the anon key: Realtime read-only on `calls` (RLS enforced). */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/public-env";

let client: SupabaseClient | null = null;

/** Returns null when the public env is not configured, so the UI can show its empty state. */
export function getAnonClient(): SupabaseClient | null {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (client === null) client = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false } });
  return client;
}
