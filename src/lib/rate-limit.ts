/** Fixed-window rate limit backed by the `rate_limits` table (works across serverless instances). */
import "server-only";
import { getServiceClient } from "@/lib/supabase/server";
import { RATE_LIMITS, type RateLimitKey } from "@/lib/rules";
import { ApiError } from "@/lib/http";
import { logger } from "@/lib/log";

/** True when allowed. On a database error the request is allowed and the error logged. [ASUMSI] fail-open */
export async function rateLimitAllows(key: RateLimitKey, id: string): Promise<boolean> {
  const cfg = RATE_LIMITS[key];
  const { data, error } = await getServiceClient().rpc("bump_rate_limit", {
    p_key: `${key}:${id}`,
    p_limit: cfg.limit,
    p_window_ms: cfg.windowMs,
  });
  if (error) {
    logger.error("rate_limit.error", { key, err: error.message });
    return true;
  }
  return data === true;
}

export async function enforceRateLimit(key: RateLimitKey, id: string, message: string): Promise<void> {
  if (!(await rateLimitAllows(key, id))) throw new ApiError(429, "rate_limited", message);
}
