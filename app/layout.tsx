import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LocalSiteKit: sites and leads for local service businesses", template: "%s" },
  description:
    "A multi-tenant site builder on Vercel: AI-drafted sites for local service businesses, published in minutes, with every quote request followed up durably.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
