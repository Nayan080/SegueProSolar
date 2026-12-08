import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";

try { loadEnvFile("../../.env"); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
export default function nextConfig(phase: string): NextConfig {
  return {
    transpilePackages: ["@segueprosolar/shared"],
    outputFileTracingRoot: resolve(process.cwd(), "../.."),
    webpack(config) {
      config.resolve.extensionAlias = { ...config.resolve.extensionAlias, ".js": [".js", ".ts", ".tsx"] };
      return config;
    },
    env: { NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "" },
    async rewrites() {
      // The Vercel gateway sends /api requests directly to the Hono service.
      if (process.env.VERCEL === "1" || process.env.VERCEL_ENV) return [];
      if (phase !== PHASE_DEVELOPMENT_SERVER && !process.env.API_ORIGIN) return [];
      const target = process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`;
      return [{ source: "/api/:path*", destination: `${target}/api/:path*` }];
    },
  };
}
