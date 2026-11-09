import Providers from "@/components/Providers";
import { Loader } from "@/components/ui/Loader";
import { Fab } from "@/components/ui/Fab";
import { OffscreenPause } from "@/components/ui/OffscreenPause";
import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { StatsBar } from "@/components/sections/StatsBar";
import { Marquee } from "@/components/sections/Marquee";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { CallDesk } from "@/components/sections/CallDesk";
import { Callouts } from "@/components/sections/Callouts";
import { WrongScore } from "@/components/sections/WrongScore";
import { HallOfWrong } from "@/components/sections/HallOfWrong";
import { FadeFeed } from "@/components/sections/FadeFeed";
import { WhyHold } from "@/components/sections/WhyHold";
import { Trust } from "@/components/sections/Trust";
import { DailyFade, Footer, HouseRules, TheDesk } from "@/components/sections/StaticSections";

/**
 * v2 UI (owner request 2026-11-10, fademan-v2.html). Order: loader, sticky header (tape + nav), Hero, live stats,
 * marquees, How it works, Call Desk, Fade your own callouts, Wrong Score, Hall of Wrong, Fade Feed, Why hold $FADE,
 * Trust the desk, House rules, The Desk, The Daily Fade, Footer (unchanged), floating "Log a call".
 * Each section carries its own `.wrap` so the marquees can run full-bleed.
 */
export default function Home() {
  return (
    <Providers>
      <Loader />
      <Nav />
      <main id="top">
        <Hero />
        <StatsBar />
        <Marquee />
        <HowItWorks />
        <div className="wrap">
          <div className="hairline" />
        </div>
        <CallDesk />
        <Callouts />
        <WrongScore />
        <HallOfWrong />
        <FadeFeed />
        <WhyHold />
        <Trust />
        <HouseRules />
        <TheDesk />
        <DailyFade />
      </main>
      <div className="wrap foot-wrap">
        <div className="hairline" />
        <Footer />
      </div>
      <Fab />
      <OffscreenPause />
    </Providers>
  );
}
