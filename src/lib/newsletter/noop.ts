/** No-op provider used until T7 is decided: logs and succeeds, sends nothing. */
import { logger } from "@/lib/log";
import type { NewsletterProvider } from "@/lib/newsletter/types";

export const noopNewsletter: NewsletterProvider = {
  name: "noop",
  async subscribe(email) {
    logger.info("newsletter.noop.subscribe", { emailDomain: email.split("@")[1] ?? "" });
    return { ok: true };
  },
  async sendDaily(subject) {
    logger.info("newsletter.noop.send", { subject });
    return false;
  },
};
