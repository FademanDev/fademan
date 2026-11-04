/** Email provider adapter (TODO(decision): T7). Emails are never stored in our database. */
export interface NewsletterProvider {
  readonly name: string;
  /** Double opt-in subscribe. Returns ok, or a reason that is safe to log. */
  subscribe(email: string): Promise<{ ok: true } | { ok: false; reason: string }>;
  /** Send the daily issue; providers that cannot send campaigns via API return false. */
  sendDaily?(subject: string, html: string, text: string): Promise<boolean>;
}
