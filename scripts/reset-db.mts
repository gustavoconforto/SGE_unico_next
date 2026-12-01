// Development only: drops every table, re-runs the Drizzle migrations and loads the test seed.
// Refuses any database that isn't on this machine, so it can never touch Neon.
import "dotenv/config";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
  console.error(`Refusing to reset ${url.hostname}: db:reset only runs against a local database.`);
  process.exit(1);
}

const { recreateDatabase } = await import("./seed.mjs");
await recreateDatabase(true);
process.exit(0);
