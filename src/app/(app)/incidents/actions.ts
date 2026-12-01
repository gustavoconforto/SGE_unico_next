"use server";

import { and, eq, isNull } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { incidentsIncident as t } from "@/db/schema/app";
import { FOREIGN_KEY_VIOLATION, pgErrorCode } from "@/lib/db-error";
import { INVALID_CHOICE, foreignKey, type FormState, parseForm, anotherUrl, formIds, formValues } from "@/lib/form";
import { requirePermission } from "@/lib/authorization";
import { enrollmentAllowed } from "@/app/(app)/enrollments/data";
import { INVALID_ENROLLMENT, batchEnrollmentError, recordFields } from "@/app/(app)/incidents/records";

const schema = z.object({ ...recordFields, incidentTypeId: foreignKey });

export async function saveRecord(id: number | null, _prev: FormState, formData: FormData): Promise<FormState> {
  await requirePermission("incidents", "edit");
  const { data, values, state } = parseForm(schema, formData);
  if (!data) return state;
  const [current] = id
    ? await db
        .select({ enrollmentId: t.enrollmentId })
        .from(t)
        .where(and(eq(t.id, id), isNull(t.cancelledAt)))
    : [];
  if (id !== null && !current) notFound();
  // Only active enrollments, or the one the record already has (ActiveEnrollmentFormMixin)
  if (!(await enrollmentAllowed(data.enrollmentId, current?.enrollmentId)))
    return { errors: INVALID_ENROLLMENT, values };
  if (id === null) {
    const [row] = await db.insert(t).values(data).returning({ id: t.id });
    const next = anotherUrl("/incidents/new", formData, ["incidentTypeId", "incidentDate"], row.id);
    if (next) redirect(next);
  } else await db.update(t).set(data).where(eq(t.id, id));
  redirect(`/incidents?msg=${id === null ? "created" : "updated"}`);
}

const batchSchema = schema.omit({ enrollmentId: true });

/** One incident per checked student, all with the same type and date. */
export async function saveBatchRecords(_prev: FormState, formData: FormData): Promise<FormState> {
  await requirePermission("incidents", "edit");
  const { data, state } = parseForm(batchSchema, formData);
  if (!data) return state;
  const ids = formIds(formData, "enrollmentId");
  const values = formValues(formData);
  const formError = await batchEnrollmentError(ids);
  if (formError) return { formError, values };
  try {
    await db.insert(t).values(ids.map((enrollmentId) => ({ enrollmentId, ...data })));
  } catch (error) {
    if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) return { errors: { incidentTypeId: [INVALID_CHOICE] }, values };
    throw error;
  }
  redirect("/incidents?msg=incidents_created");
}

/** Cancels the incident (keeps the row, records who and when); it then leaves lists, edits and penalties. */
export async function deleteRecord(id: number) {
  const session = await requirePermission("incidents", "edit");
  await db
    .update(t)
    .set({
      cancelledAt: new Date().toISOString(),
      cancelledById: session.user.id,
      cancelledBy: session.user.username ?? session.user.name,
    })
    .where(and(eq(t.id, id), isNull(t.cancelledAt)));
  redirect("/incidents?msg=deleted");
}
