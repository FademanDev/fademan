import { handle, json } from "@/lib/http";
import { getSession } from "@/lib/auth/current";
import { getServiceClient } from "@/lib/supabase/server";

export const GET = handle(async (req) => {
  const s = getSession(req);
  if (!s) return json({ address: null, pumpfunLinkedAt: null });
  const { data, error } = await getServiceClient().from("wallets").select("pumpfun_linked_at").eq("address", s.address).maybeSingle();
  if (error) throw new Error(`wallets select: ${error.message}`);
  return json({ address: s.address, pumpfunLinkedAt: data?.pumpfun_linked_at ?? null, expiresAt: new Date(s.exp * 1000).toISOString() });
});
