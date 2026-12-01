// saveGradeLocks against the dev database: a lock belongs to one school year (two throwaway years, removed afterwards).
import "dotenv/config";
import { randomInt } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { enrollmentsSchoolyear as year, gradesSubject as subject } from "@/db/schema/app";
import { allLocks } from "@/lib/grade-lock";
import { saveGradeLocks } from "./actions";

vi.mock("@/lib/authorization", () => ({ requirePermission: async () => ({ user: { role: "admin" } }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");

describe.skipIf(!local)("saveGradeLocks", () => {
  let a: number;
  let b: number;
  let key: string;

  beforeAll(async () => {
    const start = randomInt(3000, 9000);
    const rows = await db
      .insert(year)
      .values([start, start + 1].map((y) => ({ begins: `${y}-02-01`, ends: `${y}-12-10` })))
      .returning({ id: year.id });
    [a, b] = rows.map((r) => r.id);
    const [s] = await db.select({ id: subject.id }).from(subject).limit(1);
    key = `${s.id}:${randomInt(1, 6)}`;
  });
  afterAll(async () => {
    if (a) await db.delete(year).where(inArray(year.id, [a, b]));
  });

  const save = (schoolYearId: number, fields: [string, string][]) => {
    const f = new FormData();
    for (const [k, v] of fields) f.append(k, v);
    return saveGradeLocks(schoolYearId, f).catch((e: Error) => e.message);
  };

  it("locks only its own school year, and unlocking another year keeps it", async () => {
    expect(await save(a, [["lock", key]])).toBe("REDIRECT /grades/locks?msg=updated");
    expect((await allLocks(a)).has(key)).toBe(true);
    expect((await allLocks(b)).has(key)).toBe(false);

    await save(b, [["lock", key]]);
    expect((await allLocks(b)).has(key)).toBe(true);
    await save(b, [["shown", key]]);
    expect((await allLocks(b)).has(key)).toBe(false);
    expect((await allLocks(a)).has(key)).toBe(true);
  });
});
