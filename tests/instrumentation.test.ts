import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnvError, resetEnvCache } from "@/lib/env";
import { checkEnvAtStart } from "@/instrumentation";

/** Names that validateEnv requires; all cleared so getEnv() throws. */
const REQUIRED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_APP_URL",
  "PAYOUT_MODE",
  "CHAIN_PROVIDER",
  "CHAIN_ID",
  "NEXT_PUBLIC_CHAIN_ID",
  "PRICE_PROVIDER",
  "NEWSLETTER_PROVIDER",
  "CRON_SECRET",
  "SESSION_SECRET",
];

describe("instrumentation: env check at server start", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    for (const name of REQUIRED) vi.stubEnv(name, "");
    resetEnvCache();
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
    warn.mockRestore();
  });

  it("development: logs the missing variable NAMES as a warning and keeps the server running", async () => {
    await expect(checkEnvAtStart("development", undefined)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    const parsed = JSON.parse(line) as { level: string; event: string; problems: string[] };
    expect(parsed.level).toBe("warn");
    expect(parsed.event).toBe("env.incomplete");
    expect(parsed.problems.some((p) => p.startsWith("NEXT_PUBLIC_SUPABASE_URL"))).toBe(true);
    expect(parsed.problems.some((p) => p.startsWith("SESSION_SECRET"))).toBe(true);
  });

  it("production (NODE_ENV): still refuses to start", async () => {
    await expect(checkEnvAtStart("production", undefined)).rejects.toBeInstanceOf(EnvError);
    expect(warn).not.toHaveBeenCalled();
  });

  it("production (VERCEL_ENV): still refuses to start", async () => {
    await expect(checkEnvAtStart("development", "production")).rejects.toBeInstanceOf(EnvError);
  });
});
