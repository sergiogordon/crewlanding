import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LocalSiteKit · Sites that answer every lead in five minutes", template: "%s" },
  description:
    "A multi-tenant platform on Vercel for local service businesses: AI-drafted sites, and every quote request answered with renderings and a cost-sheet-priced estimate in minutes, then followed up durably.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
