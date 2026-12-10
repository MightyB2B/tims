"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { category, item, ITEM_STATUSES, location, model, photo, TEST_RESULTS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getItemByTag, logEvent, nextItemTag, TAG_RE } from "@/lib/inventory";
import { money, parseMoney, STATUS, TEST } from "@/lib/labels";
import { deletePhotoFiles, PhotoError, savePhoto } from "@/lib/photos";
import { assertUser } from "@/lib/session";

export type ItemFormState = { error?: string; fields?: Record<string, string> } | undefined;

const opt = (max: number) =>
  z
    .string()
    .max(max)
    .transform((s) => s.trim() || null)
    .nullable()
    .optional();

const ItemInput = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(120),
  brand: opt(60),
  model: opt(60),
  partNumber: opt(60),
  serial: opt(80),
  notes: opt(4000),
  categoryId: z.coerce.number().int().positive().nullable().optional(),
  modelId: z.coerce.number().int().positive().nullable().optional(),
  locationId: z.coerce.number().int().positive().nullable().optional(),
  status: z.enum(ITEM_STATUSES),
  testResult: z.enum(TEST_RESULTS),
  grade: z.enum(["A", "B", "C", "D"]).nullable().optional(),
  quantity: z.coerce.number().int().min(1).max(100000),
  cost: z.string().max(20).optional(),
  parentTag: z.string().max(24).optional(),
});

function readForm(form: FormData) {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const num = (k: string) => (get(k) ? get(k) : null);
  return {
    name: get("name") ?? "",
    brand: get("brand"),
    model: get("model"),
    partNumber: get("partNumber"),
    serial: get("serial"),
    notes: get("notes"),
    categoryId: num("categoryId"),
    modelId: num("modelId"),
    locationId: num("locationId"),
    status: get("status") ?? "in_stock",
    testResult: get("testResult") ?? "untested",
    grade: get("grade") || null,
    quantity: get("quantity") ?? "1",
    cost: get("cost"),
    parentTag: get("parentTag")?.trim().toUpperCase() || undefined,
  };
}

function echo(form: FormData) {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$")) out[k] = v;
  return out;
}

async function validateRefs(data: z.infer<typeof ItemInput>) {
  if (data.categoryId && !(await db.query.category.findFirst({ where: eq(category.id, data.categoryId) }))) return "That category no longer exists.";
  if (data.locationId && !(await db.query.location.findFirst({ where: eq(location.id, data.locationId) }))) return "That location no longer exists.";
  if (data.modelId && !(await db.query.model.findFirst({ where: eq(model.id, data.modelId) }))) return "That model no longer exists.";
  return null;
}

export async function createItemAction(_prev: ItemFormState, form: FormData): Promise<ItemFormState> {
  const user = await assertUser("editor");
  const parsed = ItemInput.safeParse(readForm(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form.", fields: echo(form) };
  const data = parsed.data;
  const costCents = parseMoney(data.cost);
  if (costCents === null) return { error: "Cost should look like 12.50.", fields: echo(form) };
  const refError = await validateRefs(data);
  if (refError) return { error: refError, fields: echo(form) };

  let parent: { id: number; tag: string; name: string } | null = null;
  if (data.parentTag) {
    if (!TAG_RE.test(data.parentTag)) return { error: "That parent tag doesn't look right.", fields: echo(form) };
    const p = await db.query.item.findFirst({ where: eq(item.tag, data.parentTag), columns: { id: true, tag: true, name: true } });
    if (!p) return { error: `No item has the tag ${data.parentTag}.`, fields: echo(form) };
    parent = p;
  }

  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > 12) return { error: "Add up to 12 photos at a time.", fields: echo(form) };

  // One transaction: the item, its tag and its first history line appear together or not at all.
  const created = sqlite.transaction(() => {
    const tag = nextItemTag();
    const row = db
      .insert(item)
      .values({
        tag,
        name: data.name,
        brand: data.brand ?? null,
        model: data.model ?? null,
        partNumber: data.partNumber ?? null,
        serial: data.serial ?? null,
        notes: data.notes ?? null,
        categoryId: data.categoryId ?? null,
        modelId: data.modelId ?? null,
        locationId: data.locationId ?? null,
        status: data.status,
        testResult: data.testResult,
        grade: data.grade ?? null,
        quantity: data.quantity,
        costCents,
        parentId: parent?.id ?? null,
        createdBy: user.id,
      })
      .returning({ id: item.id, tag: item.tag })
      .get();
    return row;
  })();

  await logEvent(created.id, "created", parent ? `Pulled from ${parent.name} (${parent.tag})` : "Added to inventory", user.id);
  if (parent) await logEvent(parent.id, "part_added", `Part pulled: ${data.name} (${created.tag})`, user.id, { child: created.tag });

  let photoError: string | null = null;
  for (const f of photos) {
    try {
      await savePhoto(f, created.id, user.id);
    } catch (err) {
      photoError = err instanceof PhotoError ? err.message : "A photo couldn't be saved.";
    }
  }
  if (photos.length && !photoError) await logEvent(created.id, "photos", `${photos.length} photo${photos.length > 1 ? "s" : ""} added`, user.id);

  revalidatePath("/items");
  redirect(`/items/${created.tag}${photoError ? `?photoError=${encodeURIComponent(photoError)}` : ""}`);
}

export async function updateItemAction(tag: string, _prev: ItemFormState, form: FormData): Promise<ItemFormState> {
  const user = await assertUser("editor");
  const current = await getItemByTag(tag);
  if (!current) return { error: "That item no longer exists." };
  const parsed = ItemInput.safeParse(readForm(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form.", fields: echo(form) };
  const data = parsed.data;
  const costCents = parseMoney(data.cost);
  if (costCents === null) return { error: "Cost should look like 12.50.", fields: echo(form) };
  const refError = await validateRefs(data);
  if (refError) return { error: refError, fields: echo(form) };

  const before = current.item;
  await db
    .update(item)
    .set({
      name: data.name,
      brand: data.brand ?? null,
      model: data.model ?? null,
      partNumber: data.partNumber ?? null,
      serial: data.serial ?? null,
      notes: data.notes ?? null,
      categoryId: data.categoryId ?? null,
      modelId: data.modelId ?? null,
      locationId: data.locationId ?? null,
      status: data.status,
      testResult: data.testResult,
      grade: data.grade ?? null,
      quantity: data.quantity,
      costCents,
      updatedAt: new Date(),
    })
    .where(eq(item.id, before.id));

  const changes: string[] = [];
  if (before.status !== data.status) changes.push(`Status: ${STATUS[before.status]?.label} → ${STATUS[data.status]?.label}`);
  if (before.testResult !== data.testResult) changes.push(`Test result: ${TEST[data.testResult]?.label}`);
  if ((before.locationId ?? null) !== (data.locationId ?? null)) {
    const loc = data.locationId ? await db.query.location.findFirst({ where: eq(location.id, data.locationId) }) : null;
    changes.push(loc ? `Moved to ${loc.name}` : "Removed from its location");
  }
  if (before.costCents !== costCents) changes.push(`Cost: ${money(costCents)}`);
  await logEvent(before.id, "edited", changes.length ? changes.join(" · ") : "Details edited", user.id);

  revalidatePath(`/items/${tag}`);
  redirect(`/items/${tag}`);
}

export async function setStatusAction(tag: string, form: FormData) {
  const user = await assertUser("editor");
  const status = z.enum(ITEM_STATUSES).safeParse(form.get("status"));
  const current = await getItemByTag(tag);
  if (!status.success || !current) return;
  // "Used in repair" is set by adding the part to a repair ticket, and items leave it by being taken off one.
  if (current.item.status === status.data || status.data === "used" || current.item.status === "used") return;
  await db.update(item).set({ status: status.data, updatedAt: new Date() }).where(eq(item.id, current.item.id));
  await logEvent(current.item.id, "status", `Status: ${STATUS[current.item.status]?.label} → ${STATUS[status.data]?.label}`, user.id);
  revalidatePath(`/items/${tag}`);
}

export async function addPhotosAction(tag: string, _prev: ItemFormState, form: FormData): Promise<ItemFormState> {
  const user = await assertUser("editor");
  const current = await getItemByTag(tag);
  if (!current) return { error: "That item no longer exists." };
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  if (files.length > 12) return { error: "Add up to 12 photos at a time." };
  let saved = 0;
  for (const f of files) {
    try {
      await savePhoto(f, current.item.id, user.id);
      saved++;
    } catch (err) {
      return { error: err instanceof PhotoError ? err.message : "A photo couldn't be saved." };
    } finally {
      if (saved) revalidatePath(`/items/${tag}`);
    }
  }
  await logEvent(current.item.id, "photos", `${saved} photo${saved > 1 ? "s" : ""} added`, user.id);
  revalidatePath(`/items/${tag}`);
  return undefined;
}

export async function setCoverAction(tag: string, photoId: string) {
  await assertUser("editor");
  const current = await getItemByTag(tag);
  if (!current) return;
  const p = await db.query.photo.findFirst({ where: and(eq(photo.id, photoId), eq(photo.itemId, current.item.id)) });
  if (!p) return;
  await db.update(item).set({ coverPhotoId: p.id }).where(eq(item.id, current.item.id));
  revalidatePath(`/items/${tag}`);
}

export async function deletePhotoAction(tag: string, photoId: string) {
  const user = await assertUser("editor");
  const current = await getItemByTag(tag);
  if (!current) return;
  const p = await db.query.photo.findFirst({ where: and(eq(photo.id, photoId), eq(photo.itemId, current.item.id)) });
  if (!p) return;
  await db.delete(photo).where(eq(photo.id, p.id));
  await deletePhotoFiles(p.id);
  if (current.item.coverPhotoId === p.id) {
    const next = await db.query.photo.findFirst({ where: eq(photo.itemId, current.item.id) });
    await db.update(item).set({ coverPhotoId: next?.id ?? null }).where(eq(item.id, current.item.id));
  }
  await logEvent(current.item.id, "photos", "Photo removed", user.id);
  revalidatePath(`/items/${tag}`);
}

export async function deleteItemAction(tag: string) {
  const user = await assertUser("owner");
  const current = await getItemByTag(tag);
  if (!current) redirect("/items");
  const child = await db.query.item.findFirst({ where: eq(item.parentId, current.item.id), columns: { id: true } });
  if (child) redirect(`/items/${tag}?deleteError=1`);
  const pics = await db.select({ id: photo.id }).from(photo).where(eq(photo.itemId, current.item.id));
  await db.delete(item).where(eq(item.id, current.item.id));
  for (const p of pics) await deletePhotoFiles(p.id);
  await audit("item.deleted", { userId: user.id, actor: user.username, target: tag, detail: { name: current.item.name } });
  revalidatePath("/items");
  redirect("/items");
}
