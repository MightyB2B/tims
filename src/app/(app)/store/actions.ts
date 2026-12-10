"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { CONTACT_PREFS, customer, device, DEVICE_KINDS, setting } from "@/db/schema";
import { audit } from "@/lib/audit";
import { CUSTOMER_RE, nextCustomerCode } from "@/lib/inventory";
import { anonymized, phoneDigits } from "@/lib/repairs";
import { hasRole } from "@/lib/roles";
import { assertUser } from "@/lib/session";
import { findCustomers, redact, SHOP_KEYS, type CustomerResult } from "@/lib/storefront";

export type FormState = { error?: string; fields?: Record<string, string> } | undefined;

const opt = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters.`)
    .transform((s) => s.trim() || null)
    .nullable()
    .optional();

function fieldsOf(form: FormData) {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$")) fields[k] = v;
  return fields;
}
const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

/**
 * The Storefront search. A server action, so what's typed (names, phone numbers) travels in a POST
 * body and never lands in a URL or an access log. Viewers get results without contact details.
 */
export async function searchStoreAction(q: string): Promise<CustomerResult[]> {
  const user = await assertUser();
  if (typeof q !== "string") return [];
  const canSee = hasRole(user.role, "editor");
  const rows = await findCustomers(q.slice(0, 80));
  return rows.map((r) => ({ ...r, customer: redact(r.customer, canSee) }));
}

/* ───────── customers ───────── */

const CustomerInput = z.object({
  name: z.string().trim().min(1, "Add the customer's name.").max(120, "Names are limited to 120 characters."),
  phone: opt(40),
  email: z
    .string()
    .trim()
    .max(200)
    .transform((s) => s || null)
    .refine((s) => s === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), "That email address doesn't look right."),
  address: opt(300),
  contactPref: z.enum(CONTACT_PREFS),
  notes: opt(4000),
});

function readCustomer(form: FormData) {
  const fields = fieldsOf(form);
  const parsed = CustomerInput.safeParse({ name: str(form, "name"), phone: str(form, "phone"), email: str(form, "email"), address: str(form, "address"), contactPref: str(form, "contactPref") || "phone", notes: str(form, "notes") });
  if (!parsed.success) return { fields, error: parsed.error.issues[0]?.message ?? "Check the form." };
  if (!parsed.data.phone && !parsed.data.email) return { fields, error: "Add a phone number or an email address, so you can tell them it's ready." };
  if (parsed.data.phone && !phoneDigits(parsed.data.phone)) return { fields, error: "That phone number doesn't have enough digits." };
  return { fields, data: { ...parsed.data, phoneDigits: phoneDigits(parsed.data.phone) } };
}

export async function createCustomerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const r = readCustomer(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  const code = sqlite.transaction(() => {
    const code = nextCustomerCode();
    db.insert(customer).values({ ...r.data, code, createdBy: user.id }).run();
    return code;
  })();
  // The audit log records who added whom by code only; contact details stay in the customer record.
  await audit("customer.created", { userId: user.id, actor: user.username, target: code });
  revalidatePath("/store");
  redirect(`/store/customers/${code}`);
}

export async function updateCustomerAction(code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  if (!CUSTOMER_RE.test(code)) return { error: "That customer no longer exists." };
  const c = await db.query.customer.findFirst({ where: eq(customer.code, code) });
  if (!c || c.anonymizedAt) return { error: "That customer no longer exists." };
  const r = readCustomer(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  const changed = (["name", "phone", "email", "address", "contactPref", "notes"] as const).filter((k) => (c[k] ?? null) !== (r.data[k] ?? null));
  await db.update(customer).set({ ...r.data, updatedAt: new Date() }).where(eq(customer.id, c.id));
  await audit("customer.updated", { userId: user.id, actor: user.username, target: code, detail: { fields: changed } });
  revalidatePath(`/store/customers/${code}`);
  redirect(`/store/customers/${code}`);
}

/**
 * Owner only. The customer's personal data is cleared, not just hidden: the name becomes
 * "Deleted customer" and contact details and notes go. Their devices and tickets stay for the books.
 */
export async function deleteCustomerAction(code: string) {
  const user = await assertUser("owner");
  if (!CUSTOMER_RE.test(code)) redirect("/store");
  const c = await db.query.customer.findFirst({ where: eq(customer.code, code) });
  if (!c || c.anonymizedAt) redirect("/store");
  await db.update(customer).set(anonymized(new Date())).where(eq(customer.id, c.id));
  await audit("customer.deleted", { userId: user.id, actor: user.username, target: code });
  revalidatePath("/store");
  redirect(`/store/customers/${code}`);
}

/* ───────── devices ───────── */

const DeviceInput = z.object({
  kind: z.enum(DEVICE_KINDS),
  brand: opt(60),
  model: z.string().trim().min(1, "Add the model, such as iPhone 13 or PS5.").max(120),
  serial: opt(80),
  imei: z
    .string()
    .trim()
    .transform((s) => s.replace(/\s/g, "") || null)
    .refine((s) => s === null || /^\d{14,16}$/.test(s), "An IMEI is 15 digits. Dial *#06# on the phone to show it."),
  color: opt(40),
  notes: opt(2000),
});

function readDevice(form: FormData) {
  const fields = fieldsOf(form);
  const parsed = DeviceInput.safeParse({ kind: str(form, "kind") || "phone", brand: str(form, "brand"), model: str(form, "model"), serial: str(form, "serial"), imei: str(form, "imei"), color: str(form, "color"), notes: str(form, "notes") });
  if (!parsed.success) return { fields, error: parsed.error.issues[0]?.message ?? "Check the form." };
  return { fields, data: parsed.data };
}

export async function createDeviceAction(customerCode: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const c = CUSTOMER_RE.test(customerCode) ? await db.query.customer.findFirst({ where: eq(customer.code, customerCode) }) : undefined;
  if (!c || c.anonymizedAt) return { error: "That customer no longer exists." };
  const r = readDevice(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  const { id } = await db.insert(device).values({ ...r.data, customerId: c.id }).returning({ id: device.id }).get();
  await audit("device.created", { userId: user.id, actor: user.username, target: customerCode, detail: { model: r.data.model } });
  revalidatePath(`/store/customers/${customerCode}`);
  redirect(str(form, "then") === "ticket" ? `/store/tickets/new?device=${id}` : `/store/customers/${customerCode}`);
}

export async function updateDeviceAction(customerCode: string, deviceId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const c = CUSTOMER_RE.test(customerCode) ? await db.query.customer.findFirst({ where: eq(customer.code, customerCode) }) : undefined;
  if (!c) return { error: "That customer no longer exists." };
  const d = await db.query.device.findFirst({ where: and(eq(device.id, deviceId), eq(device.customerId, c.id)) });
  if (!d) return { error: "That device no longer exists." };
  const r = readDevice(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  await db.update(device).set(r.data).where(eq(device.id, d.id));
  await audit("device.updated", { userId: user.id, actor: user.username, target: customerCode, detail: { device: d.id } });
  revalidatePath(`/store/customers/${customerCode}`);
  redirect(`/store/customers/${customerCode}`);
}

/* ───────── shop settings ───────── */

const ShopInput = z.object({
  "shop.name": z.string().trim().min(1, "Give the shop a name.").max(80),
  "shop.address": z.string().trim().max(300),
  "shop.phone": z.string().trim().max(40),
  "shop.email": z.string().trim().max(200),
  "shop.terms": z.string().trim().max(2000),
  "shop.warrantyDays": z.coerce.number().int("Warranty is a whole number of days.").min(0).max(3650).transform(String),
});

export async function saveShopAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("owner");
  const fields = fieldsOf(form);
  const parsed = ShopInput.safeParse(Object.fromEntries(SHOP_KEYS.map((k) => [k, str(form, k)])));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form.", fields };
  const now = new Date();
  sqlite.transaction(() => {
    for (const k of SHOP_KEYS) {
      db.insert(setting)
        .values({ key: k, value: parsed.data[k], updatedAt: now })
        .onConflictDoUpdate({ target: setting.key, set: { value: parsed.data[k], updatedAt: now } })
        .run();
    }
  })();
  await audit("shop.updated", { userId: user.id, actor: user.username });
  revalidatePath("/settings/shop");
  return { fields: { ...fields, saved: "1" } };
}
