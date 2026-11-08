/** Server-rendered sections with static copy: House rules, The Desk, The Daily Fade (form is a client island), Footer.
 *  Scroll reveals come from the client `Reveal`/`RevealGroup` boundaries; the items stay plain server markup. */
import { Mascot } from "@/components/mascot/Mascot";
import { ALT, CAST_ORDER, MISSING_CHARACTERS, POSES } from "@/components/mascot/poses";
import { NewsletterForm } from "@/components/sections/NewsletterForm";
import { Reveal, RevealGroup } from "@/components/ui/Reveal";
import { revealIndex } from "@/lib/motion";
import { BRAND_NAME, CA_PENDING, DISCLAIMER, SITE_DESCRIPTION, TOKEN_SYMBOL, X_HANDLE, X_URL } from "@/lib/brand";
import { SUPPORTED_CHAINS } from "@/lib/chain/chains";
import { addressUrl, explorerBaseUrl } from "@/lib/explorer";
import { shortAddress } from "@/lib/format";
import { getPublicEnv } from "@/lib/public-env";
import { VOID_THRESHOLD } from "@/lib/rules";

export function HouseRules() {
  return (
    <section id="rules">
      <Reveal className="sec-head" blur>
        <div className="head-art">
          <Mascot pose="rules" alt={ALT.headRules} size="head" live={false} />
          <h2>House rules</h2>
        </div>
        <p>These stop wallets from farming the pool with deliberately bad calls.</p>
      </Reveal>
      <RevealGroup className="rules" blur>
        <div className="rule" data-reveal-item style={revealIndex(0)}><h3>Liquid tokens only</h3><p>Calls are open on a list of tokens with real liquidity. No calls on {TOKEN_SYMBOL} itself.</p></div>
        <div className="rule" data-reveal-item style={revealIndex(1)}><h3>One call per token per day</h3><p>You can&apos;t hedge by calling UP and DOWN on the same token in the same window.</p></div>
        <div className="rule" data-reveal-item style={revealIndex(2)}><h3>Dead-flat is a void</h3><p>Moves under ±{(VOID_THRESHOLD * 100).toFixed(1)}% at expiry are voided and don&apos;t count either way.</p></div>
        <div className="rule" data-reveal-item style={revealIndex(3)}><h3>Hold through settlement</h3><p>The wallet must still hold the minimum {TOKEN_SYMBOL} when the call settles.</p></div>
        <div className="rule" data-reveal-item style={revealIndex(4)}><h3>Your calls only</h3><p>Fademan scores holders&apos; own logged calls. It never scores real people&apos;s posts or influencer calls.</p></div>
        <div className="rule" data-reveal-item style={revealIndex(5)}><h3>Sybil checks</h3><p>Clusters of wallets funded from one source and calling in lockstep are excluded from the pool.</p></div>
      </RevealGroup>
    </section>
  );
}

export function TheDesk() {
  const castCount = CAST_ORDER.length;
  return (
    <section id="cast">
      <Reveal className="sec-head" blur>
        <h2>The Desk</h2>
        <p>Fademan and the rest of the floor. Use them for replies, reactions and the daily results post.</p>
      </Reveal>
      <RevealGroup className="cast" variant="fan">
        {CAST_ORDER.map((pose, i) => (
          <figure className="card" key={pose} data-reveal-item style={revealIndex(i)}>
            <div className="card-img">
              <Mascot pose={pose} alt={POSES[pose].alt} size="card" chips={false} />
            </div>
            <figcaption>
              <b>{POSES[pose].name}</b>
              <span>{POSES[pose].caption}</span>
            </figcaption>
          </figure>
        ))}
        {MISSING_CHARACTERS.map((c, i) => (
          <figure className="card placeholder" key={c.key} aria-label={`${c.name}: artwork not available yet`} data-reveal-item style={revealIndex(castCount + i)}>
            <div className="card-img"><span>Artwork<br />pending</span></div>
            <figcaption>
              <b>{c.name}</b>
              <span>{c.caption}</span>
            </figcaption>
          </figure>
        ))}
      </RevealGroup>
    </section>
  );
}

export function DailyFade() {
  return (
    <section id="daily" className="news">
      <Reveal className="news-inner">
        <div className="news-art">
          <Mascot pose="waiting" alt={ALT.news} size="news" live={false} />
        </div>
        <div className="news-copy">
          <span className="label">The Daily Fade · every morning, 00:30 UTC</span>
          <h2>Yesterday&apos;s worst calls, in your inbox</h2>
          <p>The top 10 from the Hall of Wrong, the token the crowd got most wrong, and the crowd accuracy number. One email a day, unsubscribe in one click.</p>
          <NewsletterForm />
        </div>
      </Reveal>
    </section>
  );
}

/** Footer (template 580-590) extended 2026-11-09 per the owner: brand + tagline + X | network column | disclaimer + ©.
 *  Telegram removed; X points to the official account. The disclaimer stays verbatim (PRD NF8). */
export function Footer() {
  const { chainId, fadeToken } = getPublicEnv();
  const chain = chainId !== null ? SUPPORTED_CHAINS[chainId] : undefined;
  const explorer = explorerBaseUrl(chainId);
  const caLink = fadeToken ? addressUrl(chainId, fadeToken) : null;
  const year = new Date().getUTCFullYear();
  return (
    <footer>
      <Reveal className="foot-grid">
        <div className="foot-brand">
          <a className="brand" href="#top">
            <span className="brand-name">{BRAND_NAME}</span>
            <span className="brand-tick">{TOKEN_SYMBOL}</span>
          </a>
          <p className="foot-tag">{SITE_DESCRIPTION}</p>
          <a className="foot-x" href={X_URL} target="_blank" rel="noopener noreferrer">
            X <small>{X_HANDLE}</small>
          </a>
        </div>
        <div className="foot-col">
          <span className="label">Network</span>
          <ul>
            {chain && <li>{chain.name}</li>}
            {chainId !== null && <li><span className="k">Chain ID</span><code>{chainId}</code></li>}
            {explorer && <li><a href={explorer} target="_blank" rel="noopener noreferrer">Explorer</a></li>}
            <li>
              <span className="k">CA</span>
              {fadeToken ? (
                caLink ? <a href={caLink} target="_blank" rel="noopener noreferrer"><code>{shortAddress(fadeToken)}</code></a> : <code>{shortAddress(fadeToken)}</code>
              ) : (
                <span>{CA_PENDING}</span>
              )}
            </li>
          </ul>
        </div>
        <div className="foot-legal">
          <p className="disclaimer">{DISCLAIMER}</p>
          <p className="foot-copy">© {year} {BRAND_NAME}</p>
        </div>
      </Reveal>
    </footer>
  );
}
