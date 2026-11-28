import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import { StoreProvider } from "@/components/Store";

export const metadata: Metadata = {
  title: "JeevRaksha - Animal Rescue & Welfare Platform",
  description:
    "Report injured animals, get AI-triaged help from verified NGOs and vets, and track every rescue from report to recovery.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#238356" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>
          <Nav />
          <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
          <footer className="mx-auto max-w-6xl px-4 pb-10 pt-4 text-xs text-slate-500">
            JeevRaksha is a demonstration platform seeded with sample data. In an emergency, call your local animal helpline or
            veterinarian. Never put yourself at risk to rescue an animal.
          </footer>
        </StoreProvider>
      </body>
    </html>
  );
}
