import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 1000,
  statement_timeout: 1500,
  idleTimeoutMillis: 30000,
});
export const db = drizzle(pool);
