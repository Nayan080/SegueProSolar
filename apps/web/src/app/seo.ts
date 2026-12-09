import type { Metadata } from "next";

export const siteUrl = new URL("https://segueprosolar.vercel.app");
export function pageMetadata(title: string, description: string, path: string): Metadata {
  return {
    title, description, alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: "SegueProSolar", locale: "en_IN", type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}
