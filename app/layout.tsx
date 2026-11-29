import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Inter } from "next/font/google";
import "./globals.css";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import Pwa from "@/components/Pwa";
import { StoreProvider } from "@/components/Store";
import { LocaleProvider } from "@/lib/i18n";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "JeevRaksha - Animal Rescue & Welfare Platform", template: "%s · JeevRaksha" },
  description: "Report injured animals, get triaged help from verified NGOs and vets, and track every rescue from report to recovery.",
  manifest: "/manifest.webmanifest",
  applicationName: "JeevRaksha",
  appleWebApp: { capable: true, title: "JeevRaksha", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  openGraph: {
    title: "JeevRaksha - Every animal in need, reached faster",
    description: "Report an injured animal in under a minute and follow the rescue live.",
    type: "website",
    siteName: "JeevRaksha",
  },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#157c52" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans">
        <LocaleProvider>
          <StoreProvider>
            <Nav />
            <main className="page py-8">{children}</main>
            <Footer />
            <Pwa />
          </StoreProvider>
        </LocaleProvider>
        <Analytics />
      </body>
    </html>
  );
}
