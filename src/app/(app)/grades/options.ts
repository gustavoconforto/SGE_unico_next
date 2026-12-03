import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  departmentsDepartment as department,
  departmentsDepartmentTeachers as departmentTeachers,
  employeesEmployee as employee,
  gradesSubject as subject,
} from "@/db/schema/app";

export async function departmentOptions(): Promise<[number, string][]> {
  return (
    await db.select({ id: department.id, name: department.name }).from(department).orderBy(asc(department.name))
  ).map((d) => [d.id, d.name]);
}

export async function subjectOptions() {
  return db
    .select({ id: subject.id, name: subject.name, departmentId: subject.departmentId })
    .from(subject)
    .orderBy(asc(subject.name));
}

/** Employee ids of the subject's department teachers; empty when the subject has no department. */
export async function subjectTeacherIds(subjectId: number): Promise<Set<number>> {
  const rows = await db
    .select({ id: departmentTeachers.employeeId })
    .from(subject)
    .innerJoin(departmentTeachers, eq(departmentTeachers.departmentId, subject.departmentId))
    .where(eq(subject.id, subjectId));
  return new Set(rows.map((r) => r.id));
}

/** Subjects plus each department's teachers, for forms that pick a teacher of the chosen subject. */
export async function subjectTeacherOptions() {
  const [subjects, links] = await Promise.all([
    subjectOptions(),
    db
      .select({ departmentId: departmentTeachers.departmentId, id: employee.id, name: employee.name })
      .from(departmentTeachers)
      .innerJoin(employee, eq(departmentTeachers.employeeId, employee.id))
      .orderBy(asc(employee.name)),
  ]);
  const teachersByDepartment: Record<number, [number, string][]> = {};
  for (const l of links) (teachersByDepartment[l.departmentId] ??= []).push([l.id, l.name]);
  return { subjects, teachersByDepartment };
}
