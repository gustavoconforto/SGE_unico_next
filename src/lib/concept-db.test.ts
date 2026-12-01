import { randomInt } from "node:crypto";
// Concept grade against the dev database (gestao-pg): a cancelled incident's penalty doesn't count
import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import {
  enrollmentsEnrollment as enrollment,
  enrollmentsEnrollmenttype as enrollmentType,
  enrollmentsSchoolyear as year,
  incidentsIncident as incident,
  incidentsIncidenttype as incidentType,
  programsProgram as program,
  studentsStudent as student,
} from "@/db/schema/app";
import { conceptGrade } from "./incidents";

vi.mock("server-only", () => ({}));

const { conceptGrades } = await import("./concept-db");

// Writes rows: never against anything but a local database
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const unique = String(randomInt(1e12, 1e13));

describe.skipIf(!local)("conceptGrades", () => {
  const cleanup: (() => Promise<unknown>)[] = [];
  afterAll(async () => {
    for (const step of cleanup.reverse()) await step();
  });

  it("ignores cancelled incidents", async () => {
    const [p] = await db
      .insert(program)
      .values({ name: `test-${unique}` })
      .returning();
    cleanup.push(() => db.delete(program).where(eq(program.id, p.id)));
    const [y] = await db
      .insert(year)
      .values({ begins: "2031-02-03", ends: "2031-12-12", bi1Begins: "2031-02-03", bi1Ends: "2031-04-30" })
      .returning();
    cleanup.push(() => db.delete(year).where(eq(year.id, y.id)));
    const [type] = await db
      .insert(enrollmentType)
      .values({
        level: "1",
        programId: p.id,
        schoolYearId: y.id,
        startDate: y.begins,
        endDate: y.ends,
        totalPrice: "0.00",
        punctualityDiscount: "0.00",
        description: "test",
      })
      .returning();
    cleanup.push(() => db.delete(enrollmentType).where(eq(enrollmentType.id, type.id)));
    const [s] = await db
      .insert(student)
      .values({
        name: "Test Student",
        sex: "F",
        cpf: unique.slice(-11),
        rg: `t${unique}`,
        issuingAuthority: "",
        nationality: "",
        placeOfBirth: "",
        phone: "",
        mobile: "",
        email: "",
        address: "",
        neighborhood: "",
        city: "",
        state: "",
        zipCode: "",
        socialName: "",
        useSocialName: false,
        registration: `t${unique}`,
        photo: "",
        isSelfFinancial: true,
        bloodType: "O+",
        observations: "",
        schoolFrom: "",
      })
      .returning();
    cleanup.push(() => db.delete(student).where(eq(student.id, s.id)));
    const [e] = await db
      .insert(enrollment)
      .values({
        studentId: s.id,
        enrollmentTypeId: type.id,
        status: "A",
        dueDay: 10,
        enrolledAt: "2031-01-10",
        grossValue: "0.00",
        firstDiscountPercent: "0.00",
        remainingDiscountPercent: "0.00",
      })
      .returning();
    cleanup.push(() => db.delete(enrollment).where(eq(enrollment.id, e.id)));
    const [penaltyType] = await db
      .insert(incidentType)
      .values({ type: `test-${unique}`, penalty: "0.3" })
      .returning();
    cleanup.push(() => db.delete(incidentType).where(eq(incidentType.id, penaltyType.id)));
    const row = { enrollmentId: e.id, incidentTypeId: penaltyType.id, incidentDate: "2031-03-10" };
    await db.insert(incident).values([row, { ...row, cancelledAt: new Date().toISOString() }]);
    cleanup.push(() => db.delete(incident).where(eq(incident.enrollmentId, e.id)));

    const grades = await conceptGrades([e.id], 1);
    expect(grades.get(e.id)).toBe(conceptGrade("0.3", 0).toFixed(2));
  });
});
