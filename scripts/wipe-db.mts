// Empties a remote database (Neon, while in beta): drops every schema, re-runs the migrations, and with `--seed`
// loads the test seed (staff training). Asks you to type the host first, since every row (users included) is lost.
import "dotenv/config";
import { createInterface } from "node:readline/promises";

const withSeed = process.argv.includes("--seed");
const host = new URL(process.env.DATABASE_URL ?? "").hostname;
if (host.includes("-pooler")) {
  console.error(`${host} is Neon's pooled URL: run db:wipe with the direct one.`);
  process.exit(1);
}

const { DEFAULT_SEED_PASSWORD, recreateDatabase } = await import("./seed.mjs");
// The seeded logins (admin included) are reachable on the public URL, and the default password is in this repo
if (withSeed && [undefined, "", DEFAULT_SEED_PASSWORD].includes(process.env.SEED_PASSWORD)) {
  console.error("Set SEED_PASSWORD to a strong password (not the default) before seeding a remote database.");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(
  `This deletes ALL data on ${host}${withSeed ? " and loads the test seed" : ""}. Type the host to confirm: `,
);
rl.close();
if (answer.trim() !== host) {
  console.error("Host didn't match: nothing was changed.");
  process.exit(1);
}

await recreateDatabase(withSeed);
if (!withSeed) console.log("No users exist now: run `npm run create-admin` next.");
process.exit(0);
