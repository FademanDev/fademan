/** Server-rendered sections with static copy: House rules, The Desk, The Daily Fade (form is a client island), Footer.
 *  v2 UI 2026-11-10 (fademan-v2.html lines 3437-3720): House rules, The Desk and The Daily Fade follow v2; the Footer
 *  is unchanged on purpose (owner: "footer biarkan saja"). Scroll reveals come from the client `Reveal`/`RevealGroup`. */
import { Mascot } from "@/components/mascot/Mascot";
import { ALT } from "@/components/mascot/poses";
import { CastGrid } from "@/components/sections/CastGrid";
import { NewsletterForm } from "@/components/sections/NewsletterForm";
import { BrandMark } from "@/components/ui/BrandMark";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
import {
  BRAND_NAME,
  CA_PENDING,
  DISCLAIMER,
  FADE_CA_DISPLAY,
  SITE_DESCRIPTION,
  TOKEN_SYMBOL,
  X_HANDLE,
  X_URL,
} from "@/lib/brand";
import { SUPPORTED_CHAINS } from "@/lib/chain/chains";
import { addressUrl, explorerBaseUrl } from "@/lib/explorer";
import { shortAddress } from "@/lib/format";
import { getPublicEnv } from "@/lib/public-env";
import { VOID_THRESHOLD } from "@/lib/rules";

const RULES: Array<[string, React.ReactNode]> = [
  [
    "Liquid tokens only",
    <>
      Calls are open on a list of tokens with real liquidity. No calls on{" "}
      {TOKEN_SYMBOL} itself.
    </>,
  ],
  [
    "One call per token per day",
    <>
      You can&apos;t hedge by calling UP and DOWN on the same token in the same
      window.
    </>,
  ],
  [
    "Dead-flat is a void",
    <>
      Moves under ±{(VOID_THRESHOLD * 100).toFixed(1)}% at expiry are voided and
      don&apos;t count either way.
    </>,
  ],
  [
    "Hold through settlement",
    <>
      The wallet must still hold the minimum {TOKEN_SYMBOL} when the call
      settles.
    </>,
  ],
  [
    "Your calls only",
    <>
      Fademan scores holders&apos; own logged calls. It never scores real
      people&apos;s posts or influencer calls.
    </>,
  ],
  [
    "Sybil checks",
    <>
      Clusters of wallets funded from one source and calling in lockstep are
      excluded from the pool.
    </>,
  ],
];

export function HouseRules() {
  return (
    <section
      id="rules"
      className="wrap sec"
      aria-labelledby="rules-title"
      style={{ paddingTop: 0 }}
    >
      <div className="sec-head">
        <div className="row">
          <Reveal className="grid gap-3">
            <span className="label">Anti-farming</span>
            <h2 id="rules-title">House rules</h2>
          </Reveal>
          <Reveal as="p">
            These stop wallets from farming the pool with deliberately bad
            calls. All of them are enforced in code, on the server.
          </Reveal>
        </div>
      </div>
      <RevealGroup className="rules">
        {RULES.map(([title, text], i) => (
          <div
            className="rule"
            data-i={String(i + 1).padStart(2, "0")}
            key={title}
            data-reveal-item
            style={revealIndex(i)}
          >
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        ))}
      </RevealGroup>
    </section>
  );
}

export function TheDesk() {
  return (
    <section id="cast" className="wrap sec" aria-labelledby="cast-title">
      <div className="sec-head">
        <div className="row">
          <Reveal className="grid gap-3">
            <span className="label">Meet the floor</span>
            <h2 id="cast-title">The Desk</h2>
          </Reveal>
          <Reveal as="p">
            Fademan and the rest of the floor. Use them for replies, reactions
            and the daily results post. Hover to wake them up.
          </Reveal>
        </div>
      </div>
      <CastGrid />
    </section>
  );
}

export function DailyFade() {
  return (
    <section
      id="daily"
      className="wrap sec"
      aria-labelledby="news-title"
      style={{ paddingTop: 0 }}
    >
      <Reveal className="news-inner">
        <Mascot
          pose="waiting"
          alt={ALT.news}
          size="news"
          anim="rock"
          live={false}
          className="news-art"
        />
        <div className="news-copy">
          <span className="label">
            The Daily Fade · every morning, 00:30 UTC
          </span>
          <h2 id="news-title">Yesterday&apos;s worst calls, in your inbox</h2>
          <p>
            The top 10 from the Hall of Wrong, the token the crowd got most
            wrong, and the crowd accuracy number. One email a day, unsubscribe
            in one click.
          </p>
          <NewsletterForm />
        </div>
      </Reveal>
    </section>
  );
}

/** Footer (template 580-590) extended 2026-11-09 per the owner: brand + tagline + X | network column | disclaimer + ©.
 *  Telegram removed; X points to the official account. The disclaimer stays verbatim (PRD NF8). */
export function Footer() {
  const { chainId } = getPublicEnv();
  // Display only (owner 2026-12-18); the desk gate still reads NEXT_PUBLIC_FADE_TOKEN.
  const fadeToken = FADE_CA_DISPLAY;
  const chain = chainId !== null ? SUPPORTED_CHAINS[chainId] : undefined;
  const explorer = explorerBaseUrl(chainId);
  const caLink = fadeToken ? addressUrl(chainId, fadeToken) : null;
  const year = new Date().getUTCFullYear();
  return (
    <footer>
      <Reveal className="foot-grid">
        <div className="foot-brand">
          <a className="brand" href="#top">
            <BrandMark size="footer" />
            <span className="brand-name">{BRAND_NAME}</span>
            <span className="brand-tick">{TOKEN_SYMBOL}</span>
          </a>
          <p className="foot-tag">{SITE_DESCRIPTION}</p>
          <a
            className="foot-x"
            href={X_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            X <small>{X_HANDLE}</small>
          </a>
        </div>
        <div className="foot-col">
          <span className="label">Network</span>
          <ul>
            {chain && <li>{chain.name}</li>}
            {chainId !== null && (
              <li>
                <span className="k">Chain ID</span>
                <code>{chainId}</code>
              </li>
            )}
            {explorer && (
              <li>
                <a href={explorer} target="_blank" rel="noopener noreferrer">
                  Explorer
                </a>
              </li>
            )}
            <li>
              <span className="k">CA</span>
              {fadeToken ? (
                caLink ? (
                  <a href={caLink} target="_blank" rel="noopener noreferrer">
                    <code>{shortAddress(fadeToken)}</code>
                  </a>
                ) : (
                  <code>{shortAddress(fadeToken)}</code>
                )
              ) : (
                <span>{CA_PENDING}</span>
              )}
            </li>
          </ul>
        </div>
        <div className="foot-legal">
          <p className="disclaimer">{DISCLAIMER}</p>
          <p className="foot-copy">
            © {year} {BRAND_NAME}
          </p>
        </div>
      </Reveal>
    </footer>
  );
}
