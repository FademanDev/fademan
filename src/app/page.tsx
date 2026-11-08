import Providers from "@/components/Providers";
import { ScrollProgress } from "@/components/ui/ScrollProgress";
import { Tape } from "@/components/sections/Tape";
import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { CallDesk } from "@/components/sections/CallDesk";
import { Callouts } from "@/components/sections/Callouts";
import { WrongScore } from "@/components/sections/WrongScore";
import { HallOfWrong } from "@/components/sections/HallOfWrong";
import { FadeFeed } from "@/components/sections/FadeFeed";
import { DailyFade, Footer, HouseRules, TheDesk } from "@/components/sections/StaticSections";

/** Section order (F6 Callouts removed 2026-11-06, back as Axiom callouts 2026-11-09): Tape, Nav, Hero, How it works, Call Desk, Callouts, Wrong Score, Hall of Wrong, Fade Feed, House rules, The Desk, The Daily Fade, Footer.
 *  Nav sits outside `.wrap` since 2026-11-09 so it can stick full-width under the tape (DESIGN_SYSTEM §3.5). */
export default function Home() {
  return (
    <Providers>
      <ScrollProgress />
      <Tape />
      <Nav />
      <div className="wrap">
        <Hero />
        <HowItWorks />
        <CallDesk />
        <Callouts />
        <WrongScore />
        <HallOfWrong />
        <FadeFeed />
        <HouseRules />
        <TheDesk />
        <DailyFade />
        <Footer />
      </div>
    </Providers>
  );
}
