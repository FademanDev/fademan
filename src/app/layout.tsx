import type { Metadata, Viewport } from "next";
import { Gloock, Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./components.css";
import "./mascot.css";
import "./wallet.css";
import { BRAND_NAME, SITE_DESCRIPTION, THEME_COLOR_FELT } from "@/lib/brand";
import { getPublicEnv } from "@/lib/public-env";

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
    <html lang="en" className={`${gloock.variable} ${hanken.variable} ${jetbrains.variable}`}>
      <body>{children}</body>
    </html>
  );
}
