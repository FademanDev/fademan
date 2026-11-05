import { handle, json } from "@/lib/http";
import { getSession } from "@/lib/auth/current";

export const GET = handle(async (req) => {
  const s = getSession(req);
  if (!s) return json({ address: null });
  return json({ address: s.address, expiresAt: new Date(s.exp * 1000).toISOString() });
});
