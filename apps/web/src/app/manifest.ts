import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { name: "SegueProSolar", short_name: "SegueProSolar", start_url: "/", scope: "/", display: "standalone",
    theme_color: "#0B3B3C", background_color: "#FAFBF9",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/pwa/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ] };
}
