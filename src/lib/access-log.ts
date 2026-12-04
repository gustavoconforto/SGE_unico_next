import "server-only";

import { lt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";

import { db } from "@/db";
import { auditAccesslog } from "@/db/schema/auth";

/** Request header the proxy sets to the path and query being served (Server Components can't read the URL). */
export const REQUEST_URL_HEADER = "x-request-url";

/** The client's IP: the first hop of `x-forwarded-for`, else `x-real-ip`, else null. */
export function clientIp(requestHeaders: Headers): string | null {
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || requestHeaders.get("x-real-ip")?.trim() || null;
}

/** Whether the request is a router prefetch (`<Link>` in the viewport or hovered), not a visit. */
export function isPrefetch(requestHeaders: Headers): boolean {
  return requestHeaders.has("next-router-prefetch");
}

/** Records a permission check after the response is sent; repeated checks in one request are logged once, prefetches never. */
export const logAccess = cache(async (userId: string, username: string, permission: string, granted: boolean) => {
  const requestHeaders = await headers();
  if (isPrefetch(requestHeaders)) return;
  const row = {
    userId,
    username,
    permission,
    granted,
    url: requestHeaders.get(REQUEST_URL_HEADER) ?? "",
    ipAddress: clientIp(requestHeaders),
  };
  after(async () => {
    await db.insert(auditAccesslog).values(row);
    // shortcut: purges on ~1% of checks, so rows can outlive 6 months briefly; use a daily cron if LGPD needs it exact
    if (Math.random() < 0.01) await purgeExpiredAccessLog();
  });
});

/** Deletes rows older than the retention period (6 months); returns how many. */
export async function purgeExpiredAccessLog(): Promise<number> {
  const deleted = await db
    .delete(auditAccesslog)
    .where(lt(auditAccesslog.createdAt, sql`now() - ${ACCESS_LOG_RETENTION}::interval`))
    .returning({ id: auditAccesslog.id });
  return deleted.length;
}

// IP tied to a user is personal data (LGPD): keep it only this long
const ACCESS_LOG_RETENTION = "6 months";
