import { handle, json } from "@/lib/http";
import { getServiceClient } from "@/lib/supabase/server";

/** Tokens open for calls: allowed and not blocked. [ASUMSI] endpoint, ARCHITECTURE §5.1 */
export const GET = handle(async () => {
  const { data, error } = await getServiceClient()
    .from("token_rules")
    .select("mint, symbol")
    .eq("allowed", true)
    .eq("blocked", false)
    .order("symbol");
  if (error) throw new Error(`token_rules select: ${error.message}`);
  return json({ tokens: data ?? [] });
});
