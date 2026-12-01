import { and, count, desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { FilterDate, FilterSelect } from "@/components/list-controls";
import { ListPage, ListRow } from "@/components/list-page";
import { db } from "@/db";
import { auditAccesslog as log, user } from "@/db/schema/auth";
import { requireAdmin } from "@/lib/authorization";
import { PAGE_SIZE, pageParam, param, searchWhere } from "@/lib/list";

export const metadata: Metadata = { title: "Log de acesso" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const RESULTS = [
  ["1", "Permitido"],
  ["0", "Negado"],
] as const;

// Filter days are São Paulo calendar days, not UTC ones
const dayStart = (day: string) => sql`(${day}::date)::timestamp at time zone 'America/Sao_Paulo'`;

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Sao_Paulo",
});

export default async function AccessLogPage({ searchParams }: PageProps<"/access-log">) {
  await requireAdmin();
  const sp = await searchParams;
  const granted = param(sp, "granted");
  const from = param(sp, "from");
  const to = param(sp, "to");
  const where = and(
    searchWhere(param(sp, "q"), [user.username, user.name, log.url, log.permission, log.ipAddress]),
    granted === "1" || granted === "0" ? eq(log.granted, granted === "1") : undefined,
    DATE_RE.test(from) ? sql`${log.createdAt} >= ${dayStart(from)}` : undefined,
    DATE_RE.test(to) ? sql`${log.createdAt} < ${dayStart(to)} + interval '1 day'` : undefined,
  );
  const page = pageParam(sp);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: log.id,
        createdAt: log.createdAt,
        username: user.username,
        url: log.url,
        permission: log.permission,
        granted: log.granted,
        ipAddress: log.ipAddress,
      })
      .from(log)
      .leftJoin(user, eq(log.userId, user.id))
      .where(where)
      .orderBy(desc(log.createdAt), desc(log.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(log).leftJoin(user, eq(log.userId, user.id)).where(where),
  ]);
  return (
    <ListPage
      title="Log de acesso"
      searchPlaceholder="Pesquisar por usuário, endereço, permissão ou IP..."
      filters={
        <>
          <FilterSelect name="granted" label="Resultado" options={RESULTS} />
          <div className="flex gap-3">
            <FilterDate name="from" label="A partir de" />
            <FilterDate name="to" label="Até" />
          </div>
        </>
      }
      headers={["Data e hora", "Usuário", "Endereço", "Permissão", "Resultado", "IP"]}
      page={page}
      total={total}
    >
      {rows.map((r) => (
        <ListRow
          key={r.id}
          primary={1}
          cells={[
            dateTime.format(new Date(r.createdAt)),
            r.username ?? "(excluído)",
            r.url,
            r.permission,
            r.granted ? "Permitido" : "Negado",
            r.ipAddress ?? "—",
          ]}
          label={`o acesso de ${r.username ?? "usuário excluído"} em ${dateTime.format(new Date(r.createdAt))}`}
        />
      ))}
    </ListPage>
  );
}
