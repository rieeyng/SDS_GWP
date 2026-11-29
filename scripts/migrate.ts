/**
 * Applies database changes and loads starting data.
 * Netlify runs this automatically before every build (see netlify.toml).
 * Locally: `npm run db:migrate` (uses the built-in PGlite database).
 */
import path from "node:path";
import { getDb, isRemoteDatabase } from "../src/lib/db/client";
import { seed } from "../src/lib/db/seed";

async function main() {
  const db = await getDb();
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (isRemoteDatabase()) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db, { migrationsFolder });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder });
  }
  await seed(db);
  console.log(`Database ready (${isRemoteDatabase() ? "remote PostgreSQL" : "local PGlite"}).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Database migration failed:", err);
  process.exit(1);
});
