import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import { StoreProvider } from "@/components/Store";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "JeevRaksha - Animal Rescue & Welfare Platform", template: "%s · JeevRaksha" },
  description: "Report injured animals, get triaged help from verified NGOs and vets, and track every rescue from report to recovery.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#157c52" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans">
        <StoreProvider>
          <Nav />
          <main className="page py-8">{children}</main>
          <Footer />
        </StoreProvider>
      </body>
    </html>
  );
}
