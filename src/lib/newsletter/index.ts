import "server-only";
import { getEnv } from "@/lib/env";
import { noopNewsletter } from "@/lib/newsletter/noop";
import { createButtondownProvider } from "@/lib/newsletter/buttondown";
import type { NewsletterProvider } from "@/lib/newsletter/types";

let provider: NewsletterProvider | null = null;

export function getNewsletterProvider(): NewsletterProvider {
  if (provider) return provider;
  const env = getEnv();
  switch (env.newsletterProvider) {
    case "noop":
      provider = noopNewsletter;
      break;
    case "buttondown":
      provider = createButtondownProvider(env.newsletterApiKey as string);
      break;
    default:
      // beehiiv / mailchimp: TODO(decision): T7 — not implemented until a provider is chosen
      throw new Error(`newsletter provider not implemented: ${env.newsletterProvider}`);
  }
  return provider;
}

/** Template regex (index.html line 768). */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
