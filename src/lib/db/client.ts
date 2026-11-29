/**
 * Opens the database connection.
 *
 * - On Netlify (and anywhere DATABASE_URL is a postgres:// URL) it connects to
 *   the real Neon PostgreSQL database.
 * - On a developer machine or in tests with no DATABASE_URL, it uses PGlite:
 *   real PostgreSQL compiled to run inside Node, stored in a local folder.
 *   This lets the whole app run and be tested without installing anything.
 */
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof drizzlePostgres<typeof schema>>;

type Holder = { db?: Database; ready?: Promise<Database> };
const g = globalThis as unknown as { __awpDb?: Holder };
const holder: Holder = (g.__awpDb ??= {});

export function isRemoteDatabase(url = process.env.DATABASE_URL) {
  return !!url && /^postgres(ql)?:\/\//.test(url);
}

async function open(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (isRemoteDatabase(url)) {
    // max 1 connection per serverless function instance; Neon's pooled URL handles the rest.
    const client = postgres(url!, { max: 1, prepare: false });
    return drizzlePostgres(client, { schema });
  }
  if (process.env.NODE_ENV === "production" && process.env.NETLIFY) {
    throw new Error("DATABASE_URL is not set. Add it in Netlify → Site configuration → Environment variables.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const dir = process.env.PGLITE_DIR ?? ".pglite";
  const client = new PGlite(dir);
  return drizzlePglite(client, { schema }) as unknown as Database;
}

/** Returns the shared database connection (created once per server process). */
export async function getDb(): Promise<Database> {
  if (holder.db) return holder.db;
  holder.ready ??= open().then((db) => (holder.db = db));
  return holder.ready;
}

export { schema };
