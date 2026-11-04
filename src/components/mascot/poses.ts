/**
 * Mascot catalogue (DESIGN_SYSTEM.md §5): WebP path + pixel size, GLB path, template names, captions and alt texts.
 * Pure; safe on server and client.
 */
import type { MascotPose } from "@/types/domain";

export interface PoseInfo {
  pose: MascotPose;
  name: string;
  caption: string;
  /** Alt used on The Desk cards (= name, as in the template). */
  alt: string;
  width: number;
  height: number;
}

export const POSES: Record<MascotPose, PoseInfo> = {
  classic: { pose: "classic", name: "Fademan Classic", caption: "The senior broker, in a bowler hat and a tie that only points down.", alt: "Fademan Classic", width: 900, height: 813 },
  confident: { pose: "confident", name: "The Confident Clown", caption: "Sure of every call, including the ones that already settled wrong.", alt: "The Confident Clown", width: 640, height: 589 },
  analyst: { pose: "analyst", name: "The Failed Analyst", caption: "Has watched the same red candle all afternoon and still expects a bounce.", alt: "The Failed Analyst", width: 640, height: 580 },
  crystal: { pose: "crystal", name: "The Crystal Ball Trader", caption: "Finds a pattern in any chart if he squints long enough.", alt: "The Crystal Ball Trader", width: 640, height: 600 },
  hall: { pose: "hall", name: "Hall of Wrong", caption: "Holds the trophy for the day's worst record. He keeps it on the desk where clients can see it.", alt: "Hall of Wrong", width: 640, height: 539 },
  paper: { pose: "paper", name: "The Paper Trader", caption: "He called UP. The chart went down, and he is celebrating anyway.", alt: "The Paper Trader", width: 640, height: 520 },
  waiting: { pose: "waiting", name: "The Waiting Clown", caption: "Counts down the 24 hours until his call settles.", alt: "The Waiting Clown", width: 640, height: 515 },
  rules: { pose: "rules", name: "House Rules Fademan", caption: "Reads out the anti-farming rules before anyone asks.", alt: "House Rules Fademan", width: 640, height: 570 },
  crab: { pose: "crab", name: "Inverse Crab", caption: "Walks against the crowd with a sign showing both arrows, so he is never fully wrong.", alt: "Inverse Crab", width: 640, height: 592 },
  rooster: { pose: "rooster", name: "Wrong Direction Rooster", caption: "A weathervane that points wherever the wind is not going.", alt: "Wrong Direction Rooster", width: 640, height: 615 },
};

/** Order of The Desk gallery (template lines 550-559). */
export const CAST_ORDER: MascotPose[] = ["classic", "confident", "analyst", "crystal", "hall", "paper", "waiting", "rules", "crab", "rooster"];

/** Characters named in the brief that have no artwork yet; shown as labelled empty slots. */
export const MISSING_CHARACTERS = [
  { key: "headset", name: "Call Desk Fademan", caption: "Headset on, taking calls. Artwork not delivered yet." },
  { key: "lazy", name: "Lazy Broker", caption: "Artwork not delivered yet." },
] as const;

/** Context-specific alt texts (template; one pose can read differently per section). */
export const ALT = {
  hero: "Fademan, a clown stockbroker on the phone saying: Trust me. It only goes up. Sign below: 0 correct calls on record.",
  step: { confident: "Fademan with arms wide open, laughing", crystal: "Fademan studying a candle chart under a glass dome with a magnifying glass", waiting: "Fademan waiting with an hourglass", paper: "Fademan cheering at a falling chart" } as Partial<Record<MascotPose, string>>,
  desk: "Fademan at his desk, chin in hand, watching a red chart",
  headCallouts: "Fademan studying a chart with a magnifying glass",
  headHall: "Fademan hugging a Hall of Wrong trophy",
  headRules: "Fademan pointing at a House Rules scroll",
  news: "Fademan waiting with an hourglass",
  verdict: { paper: "Fademan cheering at a falling chart", confident: "Fademan laughing with arms wide open", waiting: "Fademan waiting with an hourglass", analyst: "Fademan frowning at a red chart" } as Partial<Record<MascotPose, string>>,
} as const;

export const webpPath = (pose: MascotPose): string => `/assets/mascot/2d/${pose}.webp`;
export const glbPath = (pose: MascotPose): string => `/assets/mascot/3d/${pose}.glb`;
export const MANIFEST_PATH = "/assets/mascot/3d/manifest.json";
