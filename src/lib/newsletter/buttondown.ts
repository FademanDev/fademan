/** Buttondown adapter (candidate for T7). Subscribers are created as `unactivated` so Buttondown sends the confirmation email. */
import "server-only";
import type { NewsletterProvider } from "@/lib/newsletter/types";

const BASE = "https://api.buttondown.com/v1";

export function createButtondownProvider(apiKey: string, fetchImpl: typeof fetch = fetch): NewsletterProvider {
  const headers = { authorization: `Token ${apiKey}`, "content-type": "application/json", accept: "application/json" };
  return {
    name: "buttondown",
    async subscribe(email) {
      const res = await fetchImpl(`${BASE}/subscribers`, {
        method: "POST",
        headers,
        body: JSON.stringify({ email_address: email, type: "unactivated" }),
      });
      if (res.ok) return { ok: true };
      if (res.status === 400 || res.status === 409) return { ok: true }; // already subscribed: treat as success, don't leak
      return { ok: false, reason: `HTTP ${res.status}` };
    },
    async sendDaily(subject, html) {
      const res = await fetchImpl(`${BASE}/emails`, { method: "POST", headers, body: JSON.stringify({ subject, body: html, status: "about_to_send" }) });
      return res.ok;
    },
  };
}
