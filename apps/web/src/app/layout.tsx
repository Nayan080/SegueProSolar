import type { Metadata, Viewport } from "next";
import { pageMetadata, siteUrl } from "./seo";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { SiteFooter, SiteHeader } from "./chrome";

export const metadata: Metadata = {
  ...pageMetadata("Rooftop Solar Planning for Delhi and India", "Estimate rooftop solar generation, costs and incentives, compare installers and shop solar kits in India.", "/"),
  metadataBase: siteUrl,
  title: { default: "Rooftop Solar Planning for Delhi and India | SegueProSolar", template: "%s | SegueProSolar" },
};

export const viewport: Viewport = { themeColor: "#0B3B3C" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body><SiteHeader/>{children}<SiteFooter/></body></html>;
}
