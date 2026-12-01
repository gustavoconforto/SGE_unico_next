import { randomInt } from "node:crypto";
// The createEnrollment / updateEnrollment guards against the dev database (gestao-pg): each one returns its form error and
// writes nothing, and a stale tab can't bring back an enrollment another request just ended.
import "dotenv/config";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import {
  accountsAccount as account,
  accountsAccounttype as accountType,
  accountsInstallment as installment,
  enrollmentsDiscounttype as discountType,
  enrollmentsEnrollment as enrollment,
  enrollmentsEnrollmentdiscount as enrollmentDiscount,
  enrollmentsEnrollmentneededdocument as enrollmentDocument,
  enrollmentsEnrollmenttype as enrollmentType,
  enrollmentsSchoolyear as year,
  programsProgram as program,
  studentsStudent as student,
} from "@/db/schema/app";
import { createEnrollment, updateEnrollment } from "./actions";

vi.mock("@/lib/authorization", () => ({
  requirePermission: async () => ({ user: { role: "admin" } }),
  hasPermission: async () => true,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

// Writes rows: never against anything but a local database
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const unique = String(randomInt(1e12, 1e13));

const studentRow = (n: number) => ({
  name: `Test ${n}`,
  sex: "F",
  cpf: `${unique}${n}`.slice(-11),
  rg: `t${n}${unique}`,
  registration: `t${n}${unique}`,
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
  photo: "",
  isSelfFinancial: true,
  bloodType: "",
  observations: "",
  schoolFrom: "",
});

describe.skipIf(!local)("enrollment guards", () => {
  let programId: number;
  let yearId: number;
  let typeId: number;
  let otherTypeId: number;
  let categoryId: number;
  let studentIds: number[];
  let discountIds: number[];

  const enrollmentsOf = (studentId: number) => db.select().from(enrollment).where(eq(enrollment.studentId, studentId));
  const create = (fields: Record<string, string | string[]>) => {
    const f = new FormData();
    const all = {
      studentId: String(studentIds[0]),
      enrollmentTypeId: String(typeId),
      status: "A",
      dueDay: "10",
      confirmLopsided: "on",
      ...fields,
    };
    for (const [k, v] of Object.entries(all)) for (const one of [v].flat()) f.append(k, one);
    return createEnrollment({}, f).catch((e: Error) => e.message);
  };
  const update = (id: number, status: string) => {
    const f = new FormData();
    f.set("status", status);
    return updateEnrollment(id, {}, f).catch((e: Error) => e.message);
  };
  const insertEnrollment = async (studentId: number, enrollmentTypeId: number, status: string) =>
    (
      await db
        .insert(enrollment)
        .values({ studentId, enrollmentTypeId, status, dueDay: 10, enrolledAt: "2030-03-01" })
        .returning({ id: enrollment.id })
    )[0].id;

  beforeAll(async () => {
    // Enrolling in November of the school year: two installments, the second holding 11/12
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-11-05T12:00:00-03:00"));
    [{ id: programId }] = await db
      .insert(program)
      .values({ name: `test-${unique}` })
      .returning({ id: program.id });
    [{ id: yearId }] = await db
      .insert(year)
      .values({ begins: "2030-02-01", ends: "2030-12-15" })
      .returning({ id: year.id });
    const type = {
      level: "1",
      startDate: "2030-02-01",
      endDate: "2030-12-15",
      punctualityDiscount: "0",
      description: "",
    };
    [{ id: typeId }, { id: otherTypeId }] = await db
      .insert(enrollmentType)
      .values([
        { ...type, totalPrice: "1200.00", programId, schoolYearId: yearId },
        { ...type, totalPrice: "1200.00", programId, schoolYearId: yearId },
      ])
      .returning({ id: enrollmentType.id });
    [{ id: categoryId }] = await db
      .insert(accountType)
      .values({ name: `test-enrollment-${unique}`, direction: "R" })
      .returning({ id: accountType.id });
    studentIds = (await db.insert(student).values([1, 2, 3, 4].map(studentRow)).returning({ id: student.id })).map(
      (s) => s.id,
    );
    discountIds = (
      await db
        .insert(discountType)
        .values([
          { description: `test-${unique}-a`, percentage: "60.00" },
          { description: `test-${unique}-b`, percentage: "50.00" },
        ])
        .returning({ id: discountType.id })
    ).map((d) => d.id);
  });

  afterAll(async () => {
    vi.useRealTimers();
    if (studentIds) {
      const enrollments = db
        .select({ id: enrollment.id })
        .from(enrollment)
        .where(inArray(enrollment.studentId, studentIds));
      const accounts = db.select({ id: account.id }).from(account).where(inArray(account.studentId, studentIds));
      await db.delete(installment).where(inArray(installment.accountId, accounts));
      await db.delete(account).where(inArray(account.studentId, studentIds));
      await db.delete(enrollmentDocument).where(inArray(enrollmentDocument.enrollmentId, enrollments));
      await db.delete(enrollmentDiscount).where(inArray(enrollmentDiscount.enrollmentId, enrollments));
      await db.delete(enrollment).where(inArray(enrollment.studentId, studentIds));
      await db.delete(student).where(inArray(student.id, studentIds));
    }
    if (discountIds) await db.delete(discountType).where(inArray(discountType.id, discountIds));
    if (categoryId) await db.delete(accountType).where(eq(accountType.id, categoryId));
    if (typeId) await db.delete(enrollmentType).where(eq(enrollmentType.programId, programId));
    if (yearId) await db.delete(year).where(eq(year.id, yearId));
    if (programId) await db.delete(program).where(eq(program.id, programId));
  });

  it("rejects a discount group over 100%", async () => {
    expect(await create({ firstDiscountTypes: discountIds.map(String) })).toMatchObject({
      errors: { firstDiscountTypes: [expect.stringContaining("110")] },
    });
    expect(await enrollmentsOf(studentIds[0])).toEqual([]);
  });

  it("asks to confirm a contract piled onto few installments", async () => {
    expect(await create({ confirmLopsided: "" })).toMatchObject({ errors: { confirmLopsided: [expect.any(String)] } });
    expect(await enrollmentsOf(studentIds[0])).toEqual([]);
  });

  it("refuses a student with overdue installments", async () => {
    const previous = await insertEnrollment(studentIds[1], otherTypeId, "A");
    const [{ id: accountId }] = await db
      .insert(account)
      .values({
        direction: "R",
        description: "test overdue",
        categoryId,
        enrollmentId: previous,
        studentId: studentIds[1],
        issueDate: "2030-03-01",
        grossValue: "100.00",
        discountValue: "0.00",
        notes: "",
      })
      .returning({ id: account.id });
    await db.insert(installment).values({ accountId, number: 1, dueDate: "2030-03-10", amount: "100.00", status: "A" });

    expect(await create({ studentId: String(studentIds[1]) })).toMatchObject({
      errors: { studentId: [expect.stringContaining("parcelas vencidas")] },
    });
    expect((await enrollmentsOf(studentIds[1])).map((e) => e.id)).toEqual([previous]);
  });

  it("keeps an enrollment that ended early from coming back", async () => {
    const id = await insertEnrollment(studentIds[2], typeId, "T");
    expect(await update(id, "A")).toMatchObject({ errors: { status: [expect.stringContaining("transferida")] } });
    expect((await enrollmentsOf(studentIds[2]))[0].status).toBe("T");
  });

  it("checks the ended-early rule against the row another request just ended", async () => {
    const id = await insertEnrollment(studentIds[3], typeId, "A");
    let commit!: () => void;
    let ended!: () => void;
    const endedNow = new Promise<void>((r) => (ended = r));
    const transfer = db.transaction(async (tx) => {
      await tx.update(enrollment).set({ status: "T" }).where(eq(enrollment.id, id));
      ended();
      await new Promise<void>((r) => (commit = r));
    });
    await endedNow;
    // A stale tab saves "Ativa" while the transfer is still committing
    const stale = update(id, "A");
    await new Promise((r) => setTimeout(r, 300));
    commit();
    await transfer;

    expect(await stale).toMatchObject({ errors: { status: [expect.any(String)] } });
    expect((await enrollmentsOf(studentIds[3]))[0].status).toBe("T");
  });
});
