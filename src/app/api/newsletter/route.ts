import { ApiError, clientIp, handle, json, readJson, requireSameOrigin } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MSG } from "@/lib/messages";
import { EMAIL_RE, getNewsletterProvider } from "@/lib/newsletter";
import { logger } from "@/lib/log";

export const POST = handle(async (req) => {
  requireSameOrigin(req);
  const body = (await readJson<{ email?: unknown }>(req)) ?? {};
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) throw new ApiError(400, "invalid_email", MSG.news_invalid);
  await enforceRateLimit("newsletter_ip", clientIp(req), MSG.news_rate);
  const provider = getNewsletterProvider();
  const res = await provider.subscribe(email);
  if (!res.ok) {
    logger.warn("newsletter.subscribe_failed", { provider: provider.name, reason: res.reason });
    throw new ApiError(502, "provider_failed", MSG.news_provider_down);
  }
  return json({ ok: true, message: MSG.news_ok });
});
