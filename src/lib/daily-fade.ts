/** The Daily Fade email content (PRD F9). Pure: given yesterday's numbers, returns subject/text/html. */
import { TOKEN_SYMBOL } from "@/lib/brand";

export interface DailyFadeInput {
  day: string;
  top10: Array<{ rank: number; address: string; wrongRate: number; calls: number; amount: number; dryRun: boolean }>;
  mostFaded: { symbol: string; wrongRate: number } | null;
  crowdAccuracy: number | null;
}

export const shortAddress = (a: string): string => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function buildDailyFade(input: DailyFadeInput): { subject: string; text: string; html: string } {
  const subject = `The Daily Fade · ${input.day}`;
  const rows = input.top10.map((r) =>
    `#${r.rank} ${shortAddress(r.address)} · ${pct(r.wrongRate)} wrong over ${r.calls} calls · ${r.amount.toLocaleString("en-US")} ${TOKEN_SYMBOL}${r.dryRun ? " (dry run)" : ""}`,
  );
  const faded = input.mostFaded ? `${input.mostFaded.symbol} · ${pct(input.mostFaded.wrongRate)} of calls wrong` : "No token qualified.";
  const acc = input.crowdAccuracy === null ? "No settled calls." : pct(input.crowdAccuracy);
  const text = [
    `Yesterday's worst calls (${input.day} UTC)`,
    "",
    "Hall of Wrong, top 10:",
    ...(rows.length ? rows : ["Nobody reached the minimum settled calls."]),
    "",
    `Most faded token: ${faded}`,
    `Crowd accuracy: ${acc}`,
    "",
    `${TOKEN_SYMBOL} is a meme token with no promise of value. Nothing in this email is trading advice.`,
  ].join("\n");
  const html = `<h1>Yesterday's worst calls (${esc(input.day)} UTC)</h1><h2>Hall of Wrong, top 10</h2><ol>${
    rows.length ? rows.map((r) => `<li>${esc(r)}</li>`).join("") : "<li>Nobody reached the minimum settled calls.</li>"
  }</ol><p>Most faded token: ${esc(faded)}</p><p>Crowd accuracy: ${esc(acc)}</p><p><small>${esc(TOKEN_SYMBOL)} is a meme token with no promise of value. Nothing in this email is trading advice.</small></p>`;
  return { subject, text, html };
}
