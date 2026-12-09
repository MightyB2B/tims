import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Geist, Geist_Mono } from "next/font/google";
import { ArtDefs } from "@/components/art";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from TIMS itself: no third-party requests at runtime.
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "TIMS", template: "%s · TIMS" },
  description: "Tech Inventory Management System",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0e0d" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Render every page per request, so each response gets a fresh CSP nonce (see src/proxy.ts).
  await connection();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <ArtDefs />
        {children}
      </body>
    </html>
  );
}
