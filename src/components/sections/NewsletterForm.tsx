"use client";
import { useRef, useState } from "react";
import { ApiClientError, postJson } from "@/lib/client/api";
import { popConfetti } from "@/lib/client/confetti";
import { MSG } from "@/lib/messages";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // template line 768

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ cls: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setMsg({ cls: "err", text: MSG.news_invalid });
      input.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await postJson<{ ok: true; message: string }>("/api/newsletter", { email: email.trim() });
      setMsg({ cls: "ok", text: r.message });
      setEmail("");
      void popConfetti({ particleCount: 50, spread: 60, origin: { y: 0.8 } }, ["--color-felt", "--color-brass", "--color-wrong"]);
    } catch (err) {
      setMsg({ cls: "err", text: err instanceof ApiClientError ? err.message : MSG.generic });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form className="news-form" onSubmit={submit} noValidate>
        <label htmlFor="newsemail" className="visually-hidden">Email address</label>
        <input ref={input} type="email" id="newsemail" placeholder="you@example.com" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn solid" type="submit" disabled={busy}>Subscribe</button>
      </form>
      <p className={`news-msg ${msg?.cls ?? ""}`} role="status">{msg?.text ?? ""}</p>
    </>
  );
}
