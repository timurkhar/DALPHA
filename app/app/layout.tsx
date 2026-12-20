import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Mono, Onest } from "next/font/google";
import { PublicShell } from "@/components/public-shell";
import { PublicSiteLinksProvider } from "@/components/public-site-links";
import "./globals.css";
import "./dalpha-theme.css";

const onest = Onest({
  display: "swap",
  subsets: ["cyrillic", "latin"],
  variable: "--font-dalpha-onest",
});

const plexMono = IBM_Plex_Mono({
  display: "swap",
  subsets: ["cyrillic", "latin"],
  variable: "--font-dalpha-mono",
  weight: ["400", "500", "600", "700"],
});

const publicSiteUrl = process.env.PUBLIC_SITE_URL?.trim() || "https://dalpha.example";

export const metadata: Metadata = {
  metadataBase: new URL(publicSiteUrl),
  alternates: { canonical: "/" },
  title: {
    default: "Overview · DALPHA",
    template: "%s · DALPHA",
  },
  description: "Cognitive intelligence for the crypto trenches.",
  applicationName: "DALPHA",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }] },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#202022" },
    { media: "(prefers-color-scheme: light)", color: "#e8e2d4" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`${onest.variable} ${plexMono.variable} caseui-ui`}>
        <PublicSiteLinksProvider fallbackX={process.env.CASEUI_PUBLIC_X_URL} fallbackBot={process.env.CASEUI_PUBLIC_TELEGRAM_URL}>
          <PublicShell>{children}</PublicShell>
        </PublicSiteLinksProvider>
      </body>
    </html>
  );
}
