import { defineConfig } from "drizzle-kit";
import { loadEnvFile } from "node:process";

try { loadEnvFile("../../.env"); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL || "postgresql://segue:segue_dev_password@127.0.0.1:55432/segueprosolar" },
  strict: true,
  verbose: true,
});
