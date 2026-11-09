import type { Metadata, Viewport } from "next";
import { Gloock, Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
// mascot.css first: fademan.css sizes the mascot frames per slot and must win ties
import "./mascot.css";
import "./fademan.css";
import "./motion.css";
import "./wallet.css";
import { BRAND_NAME, SITE_DESCRIPTION, THEME_COLOR_FELT } from "@/lib/brand";
import { MOTION_BOOT_SCRIPT } from "@/lib/motion-boot";
import { getPublicEnv } from "@/lib/public-env";
import { VoxelParticles } from "@/components/ui/VoxelParticles";

// Fonts per DESIGN_SYSTEM.md §2.2 (template lines 4-6). Gloock ships weight 400 only.
const gloock = Gloock({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-gloock",
  display: "swap",
});
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-hanken",
  display: "swap",
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

const { appUrl } = getPublicEnv();

export const metadata: Metadata = {
  ...(appUrl ? { metadataBase: new URL(appUrl) } : {}),
  title: BRAND_NAME,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: BRAND_NAME,
    description: SITE_DESCRIPTION,
    siteName: BRAND_NAME,
    type: "website",
  },
  twitter: {
    card: "summary",
    title: BRAND_NAME,
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: THEME_COLOR_FELT,
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the boot script below adds data-motion to <html> before React hydrates.
    <html
      lang="en"
      className={`${gloock.variable} ${hanken.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <body>
        {/* Scroll-motion boot: sets html[data-motion] before first paint (src/lib/motion-boot.ts, DESIGN_SYSTEM §7.3). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
        {/* Particle background behind the whole page (DESIGN_SYSTEM §6.2); off under reduced motion. */}
        {/* <VoxelParticles /> */}
        {children}
      </body>
    </html>
  );
}
