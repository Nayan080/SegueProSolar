import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { SiteFooter, SiteHeader } from "./chrome";

export const metadata: Metadata = {
  title: "SegueProSolar",
  description: "India solar site planning and EPC comparison",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body><SiteHeader/>{children}<SiteFooter/></body></html>;
}
