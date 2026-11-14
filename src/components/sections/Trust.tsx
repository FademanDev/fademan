/** Trust the desk (v2 UI 2026-11-10, fademan-v2.html lines 3357-3435). Static copy describing how the server
 *  already works (signed nonces, server-side prices, locked calls, idempotent payouts, dry-run → testnet → mainnet). */
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";

const CHECKS: Array<[string, string]> = [
  ["You sign, the server verifies.", "Every action is a signed Robinhood Chain message with a one-time nonce. No transaction, no token approval, nothing to drain."],
  ["Prices come from the server, never the client.", "Market cap at submit and at T+24h are fetched server-side. Your browser only sends the call."],
  ["Calls lock the moment they're in.", "No edits, no deletes, no backdating. Imported callouts only count from the moment you link."],
  ["Payouts are idempotent and public.", "Each day and wallet is paid once. Every transfer status and tx hash is recorded and viewable."],
  ["Dry-run, testnet, then mainnet.", "The distribution job graduates through three modes before it touches the real pool."],
];

export function Trust() {
  return (
    <section id="trust" className="wrap sec" aria-labelledby="trust-title" style={{ paddingTop: 0 }}>
      <div className="trust">
        <Reveal className="trust-art">
          <Mascot pose="rules" alt={ALT.headRules} size="trust" anim="nudge" live={false} />
        </Reveal>
        <div className="grid gap-7">
          <Reveal className="grid gap-3">
            <span className="label">Trust the desk</span>
            <h2 id="trust-title" style={{ fontSize: "clamp(34px, 4.6vw, 56px)" }}>
              Built so the house can&apos;t cheat. Neither can you.
            </h2>
          </Reveal>
          <RevealGroup className="checks">
            {CHECKS.map(([title, text], i) => (
              <div className="check" key={title} data-reveal-item style={revealIndex(i)}>
                <span className="ck">✓</span>
                <div>
                  <b>{title}</b>
                  <span>{text}</span>
                </div>
              </div>
            ))}
          </RevealGroup>
        </div>
      </div>
    </section>
  );
}
