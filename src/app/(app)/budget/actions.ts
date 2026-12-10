"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { BUDGET_BUCKETS, budgetTarget, expense, EXPENSE_CATEGORIES, EXPENSE_METHODS, photo } from "@/db/schema";
import { audit } from "@/lib/audit";
import { parseMoney } from "@/lib/labels";
import { deletePhotoFiles, PhotoError, savePhoto } from "@/lib/photos";
import { assertUser } from "@/lib/session";

export type FormState = { error?: string; fields?: Record<string, string> } | undefined;

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};
function fieldsOf(form: FormData) {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$")) fields[k] = v;
  return fields;
}
const opt = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters.`)
    .transform((s) => s.trim() || null);

const ExpenseInput = z.object({
  vendor: z.string().trim().min(1, "Who did you pay?").max(120, "Keep the vendor under 120 characters."),
  description: opt(200),
  category: z.enum(EXPENSE_CATEGORIES, "Pick a category."),
  method: z.enum(EXPENSE_METHODS, "Pick how you paid."),
  spentAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date you paid."),
  notes: opt(4000),
});

function readExpense(form: FormData) {
  const fields = fieldsOf(form);
  const p = ExpenseInput.safeParse({ vendor: str(form, "vendor"), description: str(form, "description"), category: str(form, "category"), method: str(form, "method"), spentAt: str(form, "spentAt"), notes: str(form, "notes") });
  if (!p.success) return { fields, error: p.error.issues[0]?.message ?? "Check the form." };
  const amount = parseMoney(str(form, "amount"));
  if (amount === null || amount <= 0) return { fields, error: "The amount should look like 49.99." };
  if (amount > 100_000_000) return { fields, error: "That amount is too large." };
  // Noon local time, so the date never slips a day either side.
  const [y, m, d] = p.data.spentAt.split("-").map(Number);
  const spentAt = new Date(y, m - 1, d, 12);
  if (Number.isNaN(spentAt.getTime()) || spentAt.getTime() > Date.now() + 2 * 86400_000) return { fields, error: "The date can't be in the future." };
  return { fields, data: { ...p.data, spentAt, amountCents: amount } };
}

export async function createExpenseAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const r = readExpense(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > 6) return { error: "Add up to 6 receipt photos.", fields: r.fields };
  const { id } = await db.insert(expense).values({ ...r.data, createdBy: user.id }).returning({ id: expense.id }).get();
  let photoError: string | null = null;
  for (const f of photos) {
    try {
      await savePhoto(f, { expenseId: id }, user.id);
    } catch (err) {
      photoError = err instanceof PhotoError ? err.message : "A photo couldn't be saved.";
      break;
    }
  }
  await audit("expense.created", { userId: user.id, actor: user.username, target: String(id), detail: { category: r.data.category, amount: r.data.amountCents } });
  revalidatePath("/budget");
  redirect(photoError ? `/budget/expenses/${id}?photoError=${encodeURIComponent(photoError)}` : `/budget/ledger?added=${id}`);
}

export async function updateExpenseAction(id: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const e = await db.query.expense.findFirst({ where: eq(expense.id, id) });
  if (!e) return { error: "That expense no longer exists." };
  const r = readExpense(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  await db.update(expense).set({ ...r.data, updatedAt: new Date() }).where(eq(expense.id, id));
  await audit("expense.updated", { userId: user.id, actor: user.username, target: String(id), detail: { from: e.amountCents, to: r.data.amountCents } });
  revalidatePath("/budget");
  redirect(`/budget/expenses/${id}`);
}

/** Owner only, like other deletions. Receipt photos go with it. */
export async function deleteExpenseAction(id: number) {
  const user = await assertUser("owner");
  const e = await db.query.expense.findFirst({ where: eq(expense.id, id) });
  if (!e) redirect("/budget/ledger");
  const pics = await db.select({ id: photo.id }).from(photo).where(eq(photo.expenseId, id));
  sqlite.transaction(() => {
    db.delete(photo).where(eq(photo.expenseId, id)).run();
    db.delete(expense).where(eq(expense.id, id)).run();
  })();
  for (const p of pics) await deletePhotoFiles(p.id);
  await audit("expense.deleted", { userId: user.id, actor: user.username, target: String(id), detail: { vendor: e.vendor, amount: e.amountCents } });
  revalidatePath("/budget");
  redirect("/budget/ledger");
}

export async function addExpensePhotosAction(id: number, _prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string } | undefined> {
  const user = await assertUser("editor");
  const e = await db.query.expense.findFirst({ where: eq(expense.id, id), columns: { id: true } });
  if (!e) return { error: "That expense no longer exists." };
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  if (files.length > 6) return { error: "Add up to 6 photos at a time." };
  try {
    for (const f of files) await savePhoto(f, { expenseId: id }, user.id);
  } catch (err) {
    return { error: err instanceof PhotoError ? err.message : "A photo couldn't be saved." };
  } finally {
    revalidatePath(`/budget/expenses/${id}`);
  }
  return undefined;
}

export async function deleteExpensePhotoAction(id: number, photoId: string) {
  await assertUser("editor");
  const p = await db.query.photo.findFirst({ where: and(eq(photo.id, photoId), eq(photo.expenseId, id)) });
  if (!p) return;
  await db.delete(photo).where(eq(photo.id, p.id));
  await deletePhotoFiles(p.id);
  revalidatePath(`/budget/expenses/${id}`);
}

/** Monthly limits per bucket. A blank box removes that limit. */
export async function saveLimitsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const fields = fieldsOf(form);
  const set: { bucket: (typeof BUDGET_BUCKETS)[number]; cents: number | null }[] = [];
  for (const b of BUDGET_BUCKETS) {
    const raw = str(form, `limit_${b}`).trim();
    if (!raw) {
      set.push({ bucket: b, cents: null });
      continue;
    }
    const c = parseMoney(raw);
    if (c === null || c < 0 || c > 100_000_000) return { error: "Limits should look like 500.00, or be left blank.", fields };
    set.push({ bucket: b, cents: c });
  }
  const now = new Date();
  sqlite.transaction(() => {
    for (const s of set) {
      if (s.cents === null) db.delete(budgetTarget).where(eq(budgetTarget.bucket, s.bucket)).run();
      else db.insert(budgetTarget).values({ bucket: s.bucket, monthlyCents: s.cents, updatedAt: now }).onConflictDoUpdate({ target: budgetTarget.bucket, set: { monthlyCents: s.cents, updatedAt: now } }).run();
    }
  })();
  await audit("budget.limits", { userId: user.id, actor: user.username, detail: Object.fromEntries(set.map((s) => [s.bucket, s.cents])) });
  revalidatePath("/budget");
  redirect("/budget");
}
