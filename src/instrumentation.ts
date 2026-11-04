/**
 * Next.js instrumentation hook: runs once when the server starts (dev and start).
 * Validates the environment up front so a missing or inconsistent variable
 * fails the start, instead of failing on the first request.
 * `next build` does not need runtime secrets, so the check is skipped during the build phase.
 *
 * Development exception (owner request, 2026-11-04): `next dev` must be able to serve the
 * frontend before Supabase/secrets exist. In development an `EnvError` is logged as a
 * warning (variable NAMES only) and the server keeps running; every `/api/*` route then
 * answers 500 through `handle()` and the sections render their empty/error states.
 * Production (`next start`, Vercel) still refuses to start. No value is ever substituted.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  await checkEnvAtStart(process.env.NODE_ENV, process.env.VERCEL_ENV);
}

/**
 * Exported for tests. Throws `EnvError` unless running in development
 * (NODE_ENV !== "production" and VERCEL_ENV !== "production").
 */
export async function checkEnvAtStart(nodeEnv: string | undefined, vercelEnv: string | undefined): Promise<void> {
  const { EnvError, getEnv } = await import("@/lib/env");
  const { logger } = await import("@/lib/log");
  try {
    getEnv(); // throws EnvError (names only, never values) when invalid
  } catch (err) {
    const strict = nodeEnv === "production" || vercelEnv === "production";
    if (strict || !(err instanceof EnvError)) throw err;
    logger.warn("env.incomplete", {
      problems: err.problems,
      note: "Development only: server keeps running for frontend work; /api/* routes answer 500 until .env.local is complete.",
    });
  }
}
