import type { Metadata } from "next";
import localFont from "next/font/local";

import "./globals.css";

import { Providers } from "@/components/common/providers";

// The fonts live in the project, so a build never depends on another website.
const bodyFont = localFont({ src: "./fonts/ibm-plex-sans-latin.woff2", variable: "--font-body", weight: "400 700" });
const displayFont = localFont({ src: "./fonts/space-grotesk-latin.woff2", variable: "--font-display", weight: "500 700" });
// Letters such as ł and ş. The browser fetches these only when a page contains one.
const bodyFontExtra = localFont({ src: "./fonts/ibm-plex-sans-latin-ext.woff2", variable: "--font-body-extra", weight: "400 700", preload: false });
const displayFontExtra = localFont({ src: "./fonts/space-grotesk-latin-ext.woff2", variable: "--font-display-extra", weight: "500 700", preload: false });
const fonts = [bodyFont, displayFont, bodyFontExtra, displayFontExtra].map((font) => font.variable).join(" ");

export const metadata: Metadata = {
  // Link previews need full addresses: set NEXT_PUBLIC_SITE_URL to the public address when building.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "AI COO", template: "%s | AI COO" },
  openGraph: { type: "website", siteName: "AI COO" },
  twitter: { card: "summary_large_image" },
  description: "See how your business is doing: cash, costs, team and stock in one place, with an assistant that answers from your own numbers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={fonts}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
