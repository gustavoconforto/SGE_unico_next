// 6-month retention against the dev database (gestao-pg)
import "dotenv/config";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { auditAccesslog } from "@/db/schema/auth";

vi.mock("server-only", () => ({}));

const { purgeExpiredAccessLog } = await import("./access-log");

// Writes rows: never against anything but a local database
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");

describe.skipIf(!local)("purgeExpiredAccessLog", () => {
  const ids: number[] = [];
  afterAll(() => db.delete(auditAccesslog).where(inArray(auditAccesslog.id, ids)));

  it("deletes rows older than 6 months and keeps newer ones", async () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    const row = { url: "/test", permission: "test.view", granted: true, userId: null, ipAddress: null };
    const inserted = await db
      .insert(auditAccesslog)
      .values([
        { ...row, createdAt: daysAgo(200) },
        { ...row, createdAt: daysAgo(170) },
      ])
      .returning({ id: auditAccesslog.id });
    ids.push(...inserted.map((r) => r.id));

    expect(await purgeExpiredAccessLog()).toBeGreaterThanOrEqual(1);
    const left = await db.select({ id: auditAccesslog.id }).from(auditAccesslog).where(inArray(auditAccesslog.id, ids));
    expect(left.map((r) => r.id)).toEqual([inserted[1].id]);
  });
});
