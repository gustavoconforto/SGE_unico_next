"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import {
  accountsAccount as account,
  accountsInstallment as installment,
  accountsPayment as payment,
  accountsSupplier as supplier,
  studentsGuardian as guardian,
} from "@/db/schema/app";
import {
  CARD_BRANDS,
  MAX_CARD_INSTALLMENTS,
  PAYMENT_METHODS,
  PENDING_STATUSES,
  formatMoney,
  installmentBalance,
  money,
  principal,
  toDb,
} from "@/lib/finance";
import { lockInstallment, outstandingSql, refreshInstallmentStatus } from "@/lib/finance-db";
import {
  type FormErrors,
  type FormState,
  INVALID_CHOICE,
  REQUIRED,
  decimalField,
  foreignKey,
  formIds,
  intField,
  optionalDate,
  parseForm,
  requiredDate,
  requiredText,
} from "@/lib/form";
import { looksLikeCmc7 } from "@/lib/cmc7";
import { personFields } from "@/lib/person";
import { searchWhere } from "@/lib/list";
import { hasPermission, requirePermission } from "@/lib/authorization";
import { type InstallmentChoice, toChoice } from "./data";

const paymentSchema = z.object({
  installmentId: foreignKey,
  paidAt: requiredDate,
  amount: decimalField({ min: 0.01, minMessage: "Informe um valor maior que zero." }),
  // Blank adjustments mean none: the form keeps them collapsed
  penalty: decimalField({ min: 0, optional: true }),
  interest: decimalField({ min: 0, optional: true }),
  monetaryAdjust: decimalField({ min: 0, optional: true }),
  discount: decimalField({ min: 0, optional: true }),
  method: z.enum(PAYMENT_METHODS.map(([c]) => c) as [string, ...string[]], { error: REQUIRED }),
  notes: z.string().trim().max(200).default(""),
});

/** Cheque details (not in Django), asked only when the method is CHQ; the date is only for a pre-dated cheque. */
const checkSchema = z.object({
  // A whole CMC-7 line reaches here only when the form couldn't split it: its check digits don't match
  checkNumber: requiredText(40)
    .refine((v) => !looksLikeCmc7(v), "Código do cheque não confere: verifique os dígitos da linha de baixo do cheque.")
    .pipe(requiredText(20)),
  checkBank: z
    .string({ error: REQUIRED })
    .trim()
    .min(1, REQUIRED)
    .regex(/^\d{3}$/, "Informe os 3 dígitos do código do banco."),
  checkBranch: requiredText(10),
  checkAccount: requiredText(20),
  checkDate: optionalDate,
  checkHolderName: requiredText(200),
  checkHolderCpf: personFields.cpf,
});
const NO_CHECK = {
  checkNumber: "",
  checkBank: "",
  checkBranch: "",
  checkAccount: "",
  checkDate: null,
  checkHolderName: "",
  checkHolderCpf: "",
};

/** Card details (not in Django), asked only when the method is CRE or DEB. */
const cardSchema = z.object({
  cardBrand: z.enum(CARD_BRANDS.map(([c]) => c) as [string, ...string[]], { error: REQUIRED }),
  cardReceipt: requiredText(20),
  cardInstallments: intField(1, MAX_CARD_INSTALLMENTS),
});
// A debit card is charged at once: no installments to ask
const debitSchema = cardSchema.extend({ cardInstallments: z.unknown().transform(() => 1) });
const NO_CARD: { cardBrand: string; cardReceipt: string; cardInstallments: number | null } = {
  cardBrand: "",
  cardReceipt: "",
  cardInstallments: null,
};
type MethodDetails = z.infer<typeof checkSchema> & typeof NO_CARD;
const NO_DETAILS: MethodDetails = { ...NO_CHECK, ...NO_CARD };

/**
 * The payer's cheque or card details, receivables only; another method (or a payable) clears them. A payment saved
 * before this screen asked for them (or from Django) stays editable while they stay blank.
 */
function methodDetails(
  direction: "R" | "P",
  formData: FormData,
  stored?: { method: string; checkNumber: string; cardBrand: string },
): { data: MethodDetails } | { errors: FormErrors } {
  const method = String(formData.get("method") ?? "");
  const unasked = (saved: string | undefined, none: object) =>
    stored?.method === method && !saved && Object.keys(none).every((k) => !String(formData.get(k) ?? "").trim());
  const schema =
    direction !== "R"
      ? null
      : method === "CHQ"
        ? !unasked(stored?.checkNumber, NO_CHECK) && checkSchema
        : method === "CRE" || method === "DEB"
          ? !unasked(stored?.cardBrand, NO_CARD) && (method === "DEB" ? debitSchema : cardSchema)
          : null;
  if (!schema) return { data: NO_DETAILS };
  const { data, state } = parseForm(schema, formData);
  return data ? { data: { ...NO_DETAILS, ...data } } : { errors: state?.errors ?? {} };
}

/** The installment search box: pending installments of one direction (ReceivableInstallmentLookupView). */
export async function searchInstallments(direction: "R" | "P", q: string): Promise<InstallmentChoice[]> {
  await requirePermission("payments", "edit");
  if (direction === "P") await requirePermission("payables", "edit");
  // Searching every pending installment is reading the book: edit-only staff pay the installment they came with
  if (!(await hasPermission("payments", "view"))) return [];
  const rows = await db
    .select({
      id: installment.id,
      number: installment.number,
      dueDate: installment.dueDate,
      amount: installment.amount,
      description: account.description,
      balance: outstandingSql,
      guardian: guardian.name,
      supplier: supplier.name,
    })
    .from(installment)
    .innerJoin(account, eq(installment.accountId, account.id))
    .leftJoin(guardian, eq(account.guardianId, guardian.id))
    .leftJoin(supplier, eq(account.supplierId, supplier.id))
    .where(
      and(
        eq(account.direction, direction),
        inArray(installment.status, PENDING_STATUSES),
        searchWhere(
          q.trim(),
          direction === "R"
            ? [account.description, guardian.name]
            : [account.description, supplier.name, supplier.document],
        ),
      ),
    )
    .orderBy(asc(installment.dueDate), asc(installment.id))
    .limit(10);
  return rows.map(toChoice);
}

/**
 * PaymentForm + PaymentSaveMixin: the principal (amount − charges + discount) must be positive and fit the
 * installment's balance, checked again with the installment row locked so a double submit can't pass twice.
 */
export async function savePayment(
  id: number | null,
  direction: "R" | "P",
  returnTo: "account" | "enrollment" | null,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requirePermission("payments", "edit");
  if (direction === "P") await requirePermission("payables", "edit");
  // Without the book (payments.view) only new payments of enrollment installments: the desk at signing
  const book = await hasPermission("payments", "view");
  if (id && !book) redirect("/forbidden");
  const [stored] = id
    ? await db
        .select({ checkNumber: payment.checkNumber, cardBrand: payment.cardBrand, method: payment.method })
        .from(payment)
        .where(eq(payment.id, id))
    : [];
  if (id && !stored) redirect("/accounts/payments");
  const { data, values, state } = parseForm(paymentSchema, formData);
  const details = methodDetails(direction, formData, stored);
  if (!data || "errors" in details)
    return { errors: { ...state?.errors, ...("errors" in details ? details.errors : {}) }, values };
  const fields = {
    ...data,
    ...details.data,
    discount: data.discount ?? "0.00",
    penalty: data.penalty ?? "0.00",
    interest: data.interest ?? "0.00",
    monetaryAdjust: data.monetaryAdjust ?? "0.00",
  };
  if (principal(fields).lte(0))
    return {
      errors: { amount: ["O valor pago mais o desconto deve ser maior que a soma de multa, juros e correção."] },
      values,
    };
  // A new payment split across methods: the main fields are the first method, each other method is one more row
  const split = id ? null : splitParts(formData, fields);
  if (split && "errors" in split) return { errors: split.errors, values };
  const rows = split?.rows ?? [fields];
  const paid = rows.reduce((sum, r) => sum.plus(principal(r)), money(0));

  const result = await db.transaction(async (tx) => {
    const target = await lockInstallment(tx, data.installmentId);
    // Read under the lock, not before it: an edit of this payment committed meanwhile changed what goes back into the balance
    const [previous] = id ? await tx.select().from(payment).where(eq(payment.id, id)).for("update") : [];
    if (id && !previous)
      return { errors: { installmentId: ["Este pagamento acabou de ser excluído por outra pessoa."] } };
    const [acc] = target
      ? await tx
          .select({ direction: account.direction, enrollmentId: account.enrollmentId })
          .from(account)
          .where(eq(account.id, target.accountId))
      : [];
    // Only installments of this direction that still accept payments, plus the current one on edit
    const sameAsBefore = previous?.installmentId === data.installmentId;
    if (
      !target ||
      acc?.direction !== direction ||
      (!book && !acc.enrollmentId) ||
      (!PENDING_STATUSES.includes(target.status) && !sameAsBefore)
    )
      return { errors: { installmentId: [INVALID_CHOICE] } };

    let balance = installmentBalance(target.amount, target.status, money(target.paid));
    // The payment being edited is already in the balance
    if (sameAsBefore) balance = balance.plus(principal(previous));
    if (paid.gt(balance))
      return {
        errors: {
          amount: [
            `Esta baixa quitaria R$ ${formatMoney(paid)} da parcela, mas o saldo é R$ ${formatMoney(balance)}. Reduza o valor ou informe multa, juros ou correção.`,
          ],
        },
      };

    // Moving the payment changes the old installment's balance too
    // shortcut: two edits moving payments between the same two installments in opposite directions deadlock; Postgres aborts one and the user resubmits
    if (previous && !sameAsBefore) {
      const old = await lockInstallment(tx, previous.installmentId);
      const [oldAcc] = old
        ? await tx.select({ direction: account.direction }).from(account).where(eq(account.id, old.accountId))
        : [];
      if (oldAcc?.direction !== direction) return { errors: { installmentId: [INVALID_CHOICE] } };
    }
    if (id) await tx.update(payment).set(fields).where(eq(payment.id, id));
    else await tx.insert(payment).values(rows);
    await refreshInstallmentStatus(tx, data.installmentId);
    if (previous && !sameAsBefore) await refreshInstallmentStatus(tx, previous.installmentId);
    return { accountId: target.accountId, enrollmentId: acc.enrollmentId };
  });
  if ("errors" in result) return { errors: result.errors, values };

  const msg = id ? "payment_updated" : "payment_created";
  // "Baixar" came from an enrollment or account page: go back there to print the receipt
  if (returnTo === "enrollment" && result.enrollmentId) redirect(`/enrollments/${result.enrollmentId}/edit?msg=${msg}`);
  if (returnTo)
    redirect(`/accounts/${direction === "R" ? "receivable" : "payable"}/${result.accountId}/edit?msg=${msg}`);
  redirect(`/accounts/payments${direction === "P" ? "?direction=P&" : "?"}msg=${msg}`);
}

type PaymentFields = z.infer<typeof paymentSchema> &
  MethodDetails & {
    penalty: string;
    interest: string;
    monetaryAdjust: string;
    discount: string;
  };
const splitAmount = decimalField({ min: 0.01, minMessage: "Informe um valor maior que zero." });

/**
 * The other methods of a split payment (`split` = row keys, `splitMethod_<k>` / `splitAmount_<k>`). Not in Django:
 * the guardian pays part in cash, part by PIX. Each method is its own payment; charges and discount stay on the
 * first (the main fields), so the total principal is the same as one payment of the sum.
 */
function splitParts(formData: FormData, fields: PaymentFields) {
  const errors: FormErrors = {};
  const parts = formIds(formData, "split").map((k) => {
    const method = paymentSchema.shape.method.safeParse(formData.get(`splitMethod_${k}`) ?? "");
    const amount = splitAmount.safeParse(formData.get(`splitAmount_${k}`) ?? "");
    if (!method.success) errors[`splitMethod_${k}`] = [REQUIRED];
    if (!amount.success) errors[`splitAmount_${k}`] = [amount.error.issues[0].message];
    return { method: method.data ?? "", amount: amount.data ?? "0" };
  });
  if (Object.keys(errors).length) return { errors };
  const zero = { penalty: "0.00", interest: "0.00", monetaryAdjust: "0.00", discount: "0.00" };
  // shortcut: the cheque or card details belong to the first method only; another split method has none
  return { rows: [fields, ...parts.map((p) => ({ ...fields, ...zero, ...NO_DETAILS, ...p }))] };
}

const batchSchema = paymentSchema.pick({ paidAt: true, method: true, notes: true });
const charge = decimalField({ min: 0, optional: true });
const ROW_FIELDS = ["penalty", "interest", "discount"] as const;

/**
 * Several installments of one receivable account paid at once (no Django equivalent): one payment per installment,
 * each settling its whole balance plus that row's multa/juros, minus its desconto. All or nothing.
 * `balance_<id>` is the balance the screen showed, so a payment saved meanwhile can't change what the guardian pays.
 */
export async function saveBatchPayment(_prev: FormState, formData: FormData): Promise<FormState> {
  await requirePermission("payments", "edit");
  const book = await hasPermission("payments", "view");
  const { data, values, state } = parseForm(batchSchema, formData);
  // Batches are receivables: one cheque or card can pay them all, and each payment row keeps its details
  const details = methodDetails("R", formData);
  // Ascending, so two batches over the same installments lock them in the same order and can't deadlock
  const ids = formIds(formData, "installment").sort((a, b) => a - b);
  if (!ids.length) return { formError: "Selecione ao menos uma parcela.", values };
  const errors: FormErrors = { ...state?.errors, ...("errors" in details ? details.errors : {}) };
  const rows = ids.map((id) => {
    const row = { id, shown: values[`balance_${id}`] ?? "", penalty: "0.00", interest: "0.00", discount: "0.00" };
    for (const k of ROW_FIELDS) {
      const parsed = charge.safeParse(values[`${k}_${id}`] ?? "");
      if (parsed.success) row[k] = parsed.data ?? "0.00";
      else errors[`${k}_${id}`] = [parsed.error.issues[0].message];
    }
    return row;
  });
  if (!data || "errors" in details || Object.keys(errors).length) return { errors, values };

  const result = await db.transaction(async (tx) => {
    // Check every installment before inserting anything: an early return commits what was already written
    const checked = [];
    let target: { accountId: number; enrollmentId: number | null } | undefined;
    for (const row of rows) {
      const locked = await lockInstallment(tx, row.id);
      const [acc] = locked
        ? await tx
            .select({ direction: account.direction, enrollmentId: account.enrollmentId })
            .from(account)
            .where(eq(account.id, locked.accountId))
        : [];
      if (
        !locked ||
        acc?.direction !== "R" ||
        (!book && !acc.enrollmentId) ||
        !PENDING_STATUSES.includes(locked.status) ||
        (target && target.accountId !== locked.accountId)
      )
        return {
          formError:
            "Uma das parcelas não aceita mais baixa (já quitada ou cancelada). Volte à matrícula e selecione de novo.",
        };
      target = { accountId: locked.accountId, enrollmentId: acc.enrollmentId };
      const balance = installmentBalance(locked.amount, locked.status, money(locked.paid));
      if (!/^\d+(\.\d+)?$/.test(row.shown) || !balance.eq(money(row.shown)))
        return {
          formError:
            "Uma das parcelas recebeu outra baixa enquanto esta tela estava aberta. Volte à matrícula e selecione de novo.",
        };
      const amount = balance.plus(money(row.penalty)).plus(money(row.interest)).minus(money(row.discount));
      if (amount.lte(0))
        return { errors: { [`discount_${row.id}`]: ["O desconto deve ser menor que o saldo mais multa e juros."] } };
      checked.push({ ...row, amount: toDb(amount) });
    }
    for (const row of checked) {
      await tx.insert(payment).values({
        installmentId: row.id,
        paidAt: data.paidAt,
        method: data.method,
        notes: data.notes,
        ...details.data,
        amount: row.amount,
        penalty: row.penalty,
        interest: row.interest,
        monetaryAdjust: "0.00",
        discount: row.discount,
      });
      await refreshInstallmentStatus(tx, row.id);
    }
    return target!;
  });
  if ("formError" in result || "errors" in result) return { ...result, values };

  redirect(
    result.enrollmentId
      ? `/enrollments/${result.enrollmentId}/edit?msg=payments_created`
      : `/accounts/receivable/${result.accountId}/edit?msg=payments_created`,
  );
}

export async function deletePayment(id: number) {
  await requirePermission("payments", "edit");
  await requirePermission("payments", "view"); // deleting starts from the book's list
  const [row] = await db
    .select({ installmentId: payment.installmentId, direction: account.direction })
    .from(payment)
    .innerJoin(installment, eq(payment.installmentId, installment.id))
    .innerJoin(account, eq(installment.accountId, account.id))
    .where(eq(payment.id, id));
  if (row?.direction === "P") await requirePermission("payables", "edit");
  if (row)
    await db.transaction(async (tx) => {
      // Like savePayment: a payment saved or deleted at the same moment would leave a stale status
      await lockInstallment(tx, row.installmentId);
      const [deleted] = await tx
        .delete(payment)
        .where(eq(payment.id, id))
        .returning({ installmentId: payment.installmentId });
      if (!deleted) return;
      if (deleted.installmentId !== row.installmentId) await lockInstallment(tx, deleted.installmentId);
      await refreshInstallmentStatus(tx, row.installmentId);
      if (deleted.installmentId !== row.installmentId) await refreshInstallmentStatus(tx, deleted.installmentId);
    });
  redirect("/accounts/payments?msg=payment_deleted");
}
