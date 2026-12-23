import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/react";
import "./globals.css";
import { PlayerProvider } from "@/lib/player-context";
import { PlayerBar } from "@/components/PlayerBar";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { OfflineIndicator } from "@/components/OfflineIndicator";

const esKlarheit = localFont({
  src: [
    { path: "./fonts/ESKlarheitGrotesk-Regular.otf", weight: "400", style: "normal" },
    { path: "./fonts/ESKlarheitGrotesk-Medium.otf", weight: "500", style: "normal" },
    { path: "./fonts/ESKlarheitGrotesk-Bold.otf", weight: "700", style: "normal" },
  ],
  variable: "--font-es-klarheit",
  display: "swap",
});

// Plakat only ships one usable display cut (Extra Bold) — no separate
// plain-Bold face exists in the trial family. Registered across the
// 700-900 range so both h1 (800) and h2 (700) resolve to it.
const esKlarheitPlakat = localFont({
  src: [{ path: "./fonts/ESKlarheitPlakat-ExtraBold.otf", weight: "700 900", style: "normal" }],
  variable: "--font-es-klarheit-plakat",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://preem.ng"),
  title: "Preem — Sell your music direct to fans in Nigeria",
  description:
    "Nigeria's direct-to-fan music marketplace. Sell early access to unreleased music in naira, distribute to Spotify & Boomplay, and get paid to your Nigerian bank.",
  manifest: "/manifest.json",
  openGraph: {
    type: "website",
    siteName: "Preem",
    title: "Preem — Sell your music direct to fans in Nigeria",
    description:
      "Sell early access to unreleased music, tickets and merch in naira — direct to your fans, paid out to your Nigerian bank.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Preem — Sell your music direct to fans in Nigeria",
    description:
      "Sell early access to unreleased music, tickets and merch in naira — direct to your fans, paid out to your Nigerian bank.",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Preem",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#17151d",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${esKlarheit.variable} ${esKlarheitPlakat.variable}`}>
      <body className="min-h-full flex flex-col bg-bg text-paper pb-20">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[9999] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#1a0d05]"
        >
          Skip to main content
        </a>
        <PlayerProvider>
          {children}
          <PlayerBar />
        </PlayerProvider>
        <ServiceWorkerRegister />
        <OfflineIndicator />
        <Analytics />
      </body>
    </html>
  );
}
