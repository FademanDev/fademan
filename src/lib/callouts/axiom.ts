/**
 * Axiom callout source (Plan A, Langkah 2), built from the owner's DevTools capture of 2026-11-09:
 * - feed: GET {AXIOM_API_BASE}/callouts-feed (Robinhood host rh-api1.axiom.trade) → array of callout items;
 * - refresh: POST {AXIOM_REFRESH_URL} body {"v":2} with the refresh cookie → new access + rotated refresh cookies.
 *
 * Flow per run: lease (one refresher at a time) → stored access token if still valid, else refresh and SAVE the
 * rotated tokens before using them → read the feed → map + keep linked wallets only → release the lease.
 *
 * Hard lines: session cookies + standard headers only. No Cloudflare challenge solving, browser automation,
 * TLS impersonation, or spoofed Origin/Referer. A refusal ends in AxiomSessionError / AxiomResponseError
 * (job fails, `calloutsDegraded`), never in a workaround. The feed has no known pagination: when its oldest item is
 * newer than `since` some callouts may have been missed; that is logged (`axiom.feed_gap`). [ASUMSI]
 */
import "server-only";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/log";
import { mapAxiomCallouts } from "@/lib/callouts/axiom-map";
import {
  ACCESS_FALLBACK_TTL_MS, AXIOM_ACCESS_COOKIE, AXIOM_REFRESH_COOKIE, accessUsable, cookiesFromSetCookie, jwtExpiry, sessionCookieHeader,
} from "@/lib/callouts/axiom-session";
import * as sessionStore from "@/lib/callouts/session-store";
import type { SessionTokens } from "@/lib/callouts/session-store";
import type { CalloutSource, ExternalCallout, FetchCalloutsInput } from "@/lib/callouts/types";

const PROVIDER = "axiom";
const LEASE_SECONDS = 120;
const UA = "FADEMAN-callout-import/0.1";
const FEED_PATH = "/callouts-feed";

export class AxiomSessionError extends Error {
  constructor(reason: string) {
    super(`axiom_session: ${reason}`);
    this.name = "AxiomSessionError";
  }
}
export class AxiomResponseError extends Error {
  constructor(reason: string) {
    super(`axiom_response: ${reason}`);
    this.name = "AxiomResponseError";
  }
}

/**
 * HTTP 425 "Too Early" on refresh (seen 2026-11-09 from a GitHub runner minutes after login): the access token is
 * still valid, so Axiom refuses to rotate yet. Not a broken session: the run imports nothing and the next run retries.
 */
export class AxiomTooEarlyError extends Error {
  constructor() {
    super("axiom_refresh_too_early");
    this.name = "AxiomTooEarlyError";
  }
}

export interface AxiomStore {
  claimLease(provider: string, leaseSeconds: number): Promise<boolean>;
  releaseLease(provider: string): Promise<void>;
  loadTokens(provider: string, keyHex: string): Promise<SessionTokens | null>;
  saveTokens(provider: string, keyHex: string, tokens: SessionTokens): Promise<void>;
}

export interface AxiomDeps {
  fetch: typeof fetch;
  store: AxiomStore;
  apiBase: string;
  refreshUrl: string;
  keyHex: string;
}

function setCookieLines(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  return typeof h.getSetCookie === "function" ? h.getSetCookie() : [];
}

async function refresh(deps: AxiomDeps, refreshToken: string, now: Date): Promise<SessionTokens> {
  const res = await deps.fetch(deps.refreshUrl, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": UA, cookie: `${AXIOM_REFRESH_COOKIE}=${refreshToken}` },
    body: JSON.stringify({ v: 2 }),
    cache: "no-store",
  });
  if (res.status === 425) throw new AxiomTooEarlyError();
  if (res.status === 401 || res.status === 403) throw new AxiomSessionError(`refresh refused (HTTP ${res.status})`);
  if (!res.ok) throw new AxiomResponseError(`refresh HTTP ${res.status}`);
  const cookies = cookiesFromSetCookie(setCookieLines(res));
  const access = cookies[AXIOM_ACCESS_COOKIE];
  if (!access) throw new AxiomSessionError("refresh returned no access token");
  return {
    accessToken: access,
    accessExpiresAt: jwtExpiry(access) ?? new Date(now.getTime() + ACCESS_FALLBACK_TTL_MS),
    refreshToken: cookies[AXIOM_REFRESH_COOKIE] ?? refreshToken,
  };
}

async function readFeed(deps: AxiomDeps, tokens: SessionTokens): Promise<{ status: number; body: unknown }> {
  const res = await deps.fetch(`${deps.apiBase.replace(/\/+$/, "")}${FEED_PATH}`, {
    headers: { accept: "application/json", "user-agent": UA, cookie: sessionCookieHeader(tokens.accessToken as string, tokens.refreshToken) },
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) return { status: res.status, body: null };
  if (!res.ok) throw new AxiomResponseError(`feed HTTP ${res.status}`);
  if (!/json/i.test(res.headers.get("content-type") ?? "")) throw new AxiomResponseError(`feed answered non-JSON (HTTP ${res.status}); possible challenge`);
  return { status: res.status, body: await res.json() };
}

export async function fetchAxiomCallouts(deps: AxiomDeps, input: FetchCalloutsInput): Promise<ExternalCallout[]> {
  if (!(await deps.store.claimLease(PROVIDER, LEASE_SECONDS))) {
    logger.info("axiom.lease_busy", {});
    return [];
  }
  try {
    return await fetchUnderLease(deps, input);
  } catch (err) {
    if (err instanceof AxiomTooEarlyError) {
      logger.info("axiom.refresh_too_early", {});
      return [];
    }
    throw err;
  } finally {
    try {
      await deps.store.releaseLease(PROVIDER);
    } catch (err) {
      logger.error("axiom.lease_release_failed", { err: err instanceof Error ? err.message : "error" });
    }
  }
}

async function fetchUnderLease(deps: AxiomDeps, input: FetchCalloutsInput): Promise<ExternalCallout[]> {
  let tokens = await deps.store.loadTokens(PROVIDER, deps.keyHex);
  if (!tokens) throw new AxiomSessionError("no session seeded (scripts/seed-axiom-session.mjs)");

  let refreshedNow = false;
  if (!accessUsable(tokens.accessToken, tokens.accessExpiresAt, input.now)) {
    tokens = await refresh(deps, tokens.refreshToken, input.now);
    await deps.store.saveTokens(PROVIDER, deps.keyHex, tokens); // persist the rotation BEFORE use
    refreshedNow = true;
  }

  let feed = await readFeed(deps, tokens);
  if (feed.body === null && !refreshedNow) {
    // stored access token revoked early: one refresh, then give up
    tokens = await refresh(deps, tokens.refreshToken, input.now);
    await deps.store.saveTokens(PROVIDER, deps.keyHex, tokens);
    feed = await readFeed(deps, tokens);
  }
  if (feed.body === null) throw new AxiomSessionError(`feed refused (HTTP ${feed.status})`);

  const all = mapAxiomCallouts(feed.body);
  if (all.length > 0) {
    const oldest = Math.min(...all.map((c) => c.postedAt.getTime()));
    if (oldest > input.since.getTime()) logger.warn("axiom.feed_gap", { items: all.length, oldest: new Date(oldest).toISOString(), since: input.since.toISOString() });
  }
  const wanted = new Set(input.wallets.map((w) => w.toLowerCase()));
  return all.filter((c) => wanted.has(c.wallet) && c.postedAt.getTime() >= input.since.getTime());
}

export function createAxiomSource(): CalloutSource {
  return {
    name: "axiom",
    async fetch(input) {
      const env = getEnv();
      if (!env.axiomApiBase || !env.axiomRefreshUrl || !env.integrationTokenKey) throw new AxiomSessionError("axiom env not configured");
      return fetchAxiomCallouts(
        { fetch, store: sessionStore, apiBase: env.axiomApiBase, refreshUrl: env.axiomRefreshUrl, keyHex: env.integrationTokenKey },
        input,
      );
    },
  };
}
