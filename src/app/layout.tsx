import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource/atkinson-hyperlegible-next/latin-400.css";
import "@fontsource/atkinson-hyperlegible-next/latin-700.css";
import "@fontsource/atkinson-hyperlegible-next/latin-800.css";
import { ApplySettings } from "@/components/ApplySettings";
import { Nav } from "@/components/Nav";
import { DESCRIPTION, SITE } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Place Compass", template: "%s | Place Compass" },
  description: DESCRIPTION,
  openGraph: { siteName: "Place Compass", type: "website" },
  // Remove when the app is ready for the public.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0E4A43", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ApplySettings />
        <a href="#main" className="skip">Skip to main content</a>
        <header className="site-header">
          <Link href="/" className="brand" aria-label="Place Compass home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-reversed.svg" alt="" height={36} />
          </Link>
          <Nav />
        </header>
        <p className="notice">Test version. Few places are checked so far.</p>
        <main id="main" tabIndex={-1}>{children}</main>
      </body>
    </html>
  );
}
