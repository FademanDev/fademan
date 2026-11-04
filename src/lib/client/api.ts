"use client";
/** Browser-side fetch helper for /api/*. Same-origin cookies; `{ error: { code, message } }` → ApiClientError. */

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiClientError(res.status, err?.code ?? "http_error", err?.message ?? "Something broke on the desk. Nothing was locked. Try again.");
  }
  return body as T;
}

export const postJson = <T>(path: string, data: unknown): Promise<T> => apiFetch<T>(path, { method: "POST", body: JSON.stringify(data) });
