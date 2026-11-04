import { handle, json, requireSameOrigin } from "@/lib/http";
import { sessionClearCookieHeader } from "@/lib/auth/current";

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  return json({ ok: true }, { headers: { "set-cookie": sessionClearCookieHeader() } });
});
