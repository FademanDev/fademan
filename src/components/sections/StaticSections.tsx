/** Server-rendered sections with static copy: House rules, The Desk, The Daily Fade (form is a client island), Footer. */
import { Mascot } from "@/components/mascot/Mascot";
import { ALT, CAST_ORDER, MISSING_CHARACTERS, POSES } from "@/components/mascot/poses";
import { NewsletterForm } from "@/components/sections/NewsletterForm";
import { BRAND_NAME, DISCLAIMER, TOKEN_SYMBOL } from "@/lib/brand";
import { VOID_THRESHOLD } from "@/lib/rules";

export function HouseRules() {
  return (
    <section id="rules">
      <div className="sec-head">
        <div className="head-art">
          <Mascot pose="rules" alt={ALT.headRules} size="head" live={false} />
          <h2>House rules</h2>
        </div>
        <p>These stop wallets from farming the pool with deliberately bad calls.</p>
      </div>
      <div className="rules">
        <div className="rule"><h3>Liquid tokens only</h3><p>Calls are open on a list of tokens with real liquidity. No calls on {TOKEN_SYMBOL} itself.</p></div>
        <div className="rule"><h3>One call per token per day</h3><p>You can&apos;t hedge by calling UP and DOWN on the same token in the same window.</p></div>
        <div className="rule"><h3>Dead-flat is a void</h3><p>Moves under ±{(VOID_THRESHOLD * 100).toFixed(1)}% at expiry are voided and don&apos;t count either way.</p></div>
        <div className="rule"><h3>Hold through settlement</h3><p>The wallet must still hold the minimum {TOKEN_SYMBOL} when the call settles.</p></div>
        <div className="rule"><h3>Your calls only</h3><p>Fademan scores holders&apos; own logged calls. It never scores real people&apos;s posts or influencer calls.</p></div>
        <div className="rule"><h3>Sybil checks</h3><p>Clusters of wallets funded from one source and calling in lockstep are excluded from the pool.</p></div>
      </div>
    </section>
  );
}

export function TheDesk() {
  return (
    <section id="cast">
      <div className="sec-head">
        <h2>The Desk</h2>
        <p>Fademan and the rest of the floor. Use them for replies, reactions and the daily results post.</p>
      </div>
      <div className="cast">
        {CAST_ORDER.map((pose) => (
          <figure className="card" key={pose}>
            <div className="card-img">
              <Mascot pose={pose} alt={POSES[pose].alt} size="card" chips={false} />
            </div>
            <figcaption>
              <b>{POSES[pose].name}</b>
              <span>{POSES[pose].caption}</span>
            </figcaption>
          </figure>
        ))}
        {MISSING_CHARACTERS.map((c) => (
          <figure className="card placeholder" key={c.key} aria-label={`${c.name}: artwork not available yet`}>
            <div className="card-img"><span>Artwork<br />pending</span></div>
            <figcaption>
              <b>{c.name}</b>
              <span>{c.caption}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function DailyFade() {
  return (
    <section id="daily" className="news">
      <div className="news-inner">
        <div className="news-art">
          <Mascot pose="waiting" alt={ALT.news} size="news" live={false} />
        </div>
        <div className="news-copy">
          <span className="label">The Daily Fade · every morning, 00:30 UTC</span>
          <h2>Yesterday&apos;s worst calls, in your inbox</h2>
          <p>The top 10 from the Hall of Wrong, the token the crowd got most wrong, and the crowd accuracy number. One email a day, unsubscribe in one click.</p>
          <NewsletterForm />
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="foot">
        <a className="brand" href="#top">
          <span className="brand-name">{BRAND_NAME}</span>
          <span className="brand-tick">{TOKEN_SYMBOL}</span>
        </a>
        <div className="links" style={{ display: "flex" }}>
          <a href="https://x.com" target="_blank" rel="noopener">X</a>
          <a href="https://t.me" target="_blank" rel="noopener">Telegram</a>
          <a href="#rules">Rules</a>
        </div>
      </div>
      <p className="disclaimer">{DISCLAIMER}</p>
    </footer>
  );
}
