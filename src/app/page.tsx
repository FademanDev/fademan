import Providers from "@/components/Providers";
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

/** Section order per the brief: Tape, Nav, Hero, How it works, Call Desk, Callouts, Wrong Score, Hall of Wrong, Fade Feed, House rules, The Desk, The Daily Fade, Footer. */
export default function Home() {
  return (
    <Providers>
      <Tape />
      <div className="wrap">
        <Nav />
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
