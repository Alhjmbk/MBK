import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

let pool: Pool | undefined;
let db: ReturnType<typeof drizzle> | undefined;

export function getPool() {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL or NETLIFY_DB_URL is required");
  }

  pool = globalForDb.__arenaNextJsPostgresqlPool ?? new Pool({ connectionString });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }

  return pool;
}

export function getDb() {
  return (db ??= drizzle(getPool()));
}
