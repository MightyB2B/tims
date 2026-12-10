"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { location, photo, tool } from "@/db/schema";
import { audit } from "@/lib/audit";
import { nextToolCode, TOOL_RE } from "@/lib/inventory";
import { parseMoney } from "@/lib/labels";
import { deletePhotoFiles, PhotoError, savePhoto } from "@/lib/photos";
import { assertUser } from "@/lib/session";
import { getTool } from "@/lib/tools";

export type ToolFormState = { error?: string; fields?: Record<string, string> } | undefined;

const opt = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters.`)
    .transform((s) => s.trim() || null)
    .nullable()
    .optional();

const ToolInput = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(120, "Names are limited to 120 characters."),
  brand: opt(60),
  serial: opt(80),
  notes: opt(4000),
  quantity: z.coerce.number().int("Quantities are whole numbers.").min(1).max(1000),
  locationId: z.coerce.number().int().positive().nullable(),
  acquiredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date you got it."),
});

function readForm(form: FormData) {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$")) fields[k] = v;
  const parsed = ToolInput.safeParse({
    name: get("name"),
    brand: get("brand"),
    serial: get("serial"),
    notes: get("notes"),
    quantity: get("quantity") || "1",
    locationId: get("locationId") || null,
    acquiredAt: get("acquiredAt"),
  });
  const cost = parseMoney(get("cost"));
  if (!parsed.success) return { fields, error: parsed.error.issues[0]?.message ?? "Check the form." };
  if (cost === null) return { fields, error: "The cost should look like 49.99." };
  const acquiredAt = new Date(`${parsed.data.acquiredAt}T12:00:00Z`);
  if (Number.isNaN(acquiredAt.getTime()) || acquiredAt.getTime() > Date.now() + 2 * 86400_000) return { fields, error: "The date can't be in the future." };
  return { fields, data: { ...parsed.data, costCents: cost, acquiredAt } };
}

async function locationExists(id: number | null) {
  return !id || !!(await db.query.location.findFirst({ where: eq(location.id, id), columns: { id: true } }));
}

/** Add a tool by hand, for one bought before TIMS or outside a purchase order. */
export async function createToolAction(_prev: ToolFormState, form: FormData): Promise<ToolFormState> {
  const user = await assertUser("editor");
  const r = readForm(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  if (!(await locationExists(r.data.locationId))) return { error: "That location no longer exists.", fields: r.fields };
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > 12) return { error: "Add up to 12 photos at a time.", fields: r.fields };

  const created = sqlite.transaction(() => {
    const code = nextToolCode();
    const { id } = db
      .insert(tool)
      .values({ code, name: r.data.name, brand: r.data.brand ?? null, serial: r.data.serial ?? null, notes: r.data.notes ?? null, quantity: r.data.quantity, costCents: r.data.costCents, acquiredAt: r.data.acquiredAt, locationId: r.data.locationId, createdBy: user.id })
      .returning({ id: tool.id })
      .get();
    return { id, code };
  })();

  let photoError: string | null = null;
  for (const f of photos) {
    try {
      await savePhoto(f, { toolId: created.id }, user.id);
    } catch (err) {
      photoError = err instanceof PhotoError ? err.message : "A photo couldn't be saved.";
      break;
    }
  }
  await audit("tool.created", { userId: user.id, actor: user.username, target: created.code, detail: { name: r.data.name } });
  revalidatePath("/tools");
  redirect(`/tools/${created.code}${photoError ? `?photoError=${encodeURIComponent(photoError)}` : ""}`);
}

export async function updateToolAction(code: string, _prev: ToolFormState, form: FormData): Promise<ToolFormState> {
  const user = await assertUser("editor");
  const current = await getTool(code);
  if (!current) return { error: "That tool no longer exists." };
  const r = readForm(form);
  if (!r.data) return { error: r.error, fields: r.fields };
  if (!(await locationExists(r.data.locationId))) return { error: "That location no longer exists.", fields: r.fields };
  await db
    .update(tool)
    .set({ name: r.data.name, brand: r.data.brand ?? null, serial: r.data.serial ?? null, notes: r.data.notes ?? null, quantity: r.data.quantity, costCents: r.data.costCents, acquiredAt: r.data.acquiredAt, locationId: r.data.locationId, updatedAt: new Date() })
    .where(eq(tool.id, current.tool.id));
  await audit("tool.updated", { userId: user.id, actor: user.username, target: code });
  revalidatePath("/tools");
  revalidatePath(`/tools/${code}`);
  redirect(`/tools/${code}`);
}

/** Retire a tool that's broken, sold or given away; it stays on record. Or bring it back. */
export async function setToolRetiredAction(code: string) {
  const user = await assertUser("editor");
  const current = await getTool(code);
  if (!current) return;
  const retire = !current.tool.retiredAt;
  await db.update(tool).set({ retiredAt: retire ? new Date() : null, updatedAt: new Date() }).where(eq(tool.id, current.tool.id));
  await audit(retire ? "tool.retired" : "tool.restored", { userId: user.id, actor: user.username, target: code });
  revalidatePath("/tools");
  revalidatePath(`/tools/${code}`);
}

/** Owner only, like items. Tools from a purchase order stay on record (retire them instead), so the spend still adds up. */
export async function deleteToolAction(code: string) {
  const user = await assertUser("owner");
  const current = await getTool(code);
  if (!current) redirect("/tools");
  if (current.tool.purchaseLineId) redirect(`/tools/${code}`);
  const pics = await db.select({ id: photo.id }).from(photo).where(eq(photo.toolId, current.tool.id));
  sqlite.transaction(() => {
    db.delete(photo).where(eq(photo.toolId, current.tool.id)).run();
    db.delete(tool).where(eq(tool.id, current.tool.id)).run();
  })();
  for (const p of pics) await deletePhotoFiles(p.id);
  await audit("tool.deleted", { userId: user.id, actor: user.username, target: code, detail: { name: current.tool.name } });
  revalidatePath("/tools");
  redirect("/tools");
}

/* ───────── photos ───────── */

async function loadTool(code: string) {
  return TOOL_RE.test(code) ? ((await db.query.tool.findFirst({ where: eq(tool.code, code) })) ?? null) : null;
}

export async function addToolPhotosAction(code: string, _prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string } | undefined> {
  const user = await assertUser("editor");
  const t = await loadTool(code);
  if (!t) return { error: "That tool no longer exists." };
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  if (files.length > 12) return { error: "Add up to 12 photos at a time." };
  try {
    for (const f of files) await savePhoto(f, { toolId: t.id }, user.id);
  } catch (err) {
    return { error: err instanceof PhotoError ? err.message : "A photo couldn't be saved." };
  } finally {
    revalidatePath(`/tools/${code}`);
  }
  return undefined;
}

export async function setToolCoverAction(code: string, photoId: string) {
  await assertUser("editor");
  const t = await loadTool(code);
  if (!t) return;
  const p = await db.query.photo.findFirst({ where: and(eq(photo.id, photoId), eq(photo.toolId, t.id)) });
  if (!p) return;
  await db.update(tool).set({ coverPhotoId: p.id }).where(eq(tool.id, t.id));
  revalidatePath(`/tools/${code}`);
}

export async function deleteToolPhotoAction(code: string, photoId: string) {
  await assertUser("editor");
  const t = await loadTool(code);
  if (!t) return;
  const p = await db.query.photo.findFirst({ where: and(eq(photo.id, photoId), eq(photo.toolId, t.id)) });
  if (!p) return;
  await db.delete(photo).where(eq(photo.id, p.id));
  await deletePhotoFiles(p.id);
  if (t.coverPhotoId === p.id) {
    const next = await db.query.photo.findFirst({ where: eq(photo.toolId, t.id) });
    await db.update(tool).set({ coverPhotoId: next?.id ?? null }).where(eq(tool.id, t.id));
  }
  revalidatePath(`/tools/${code}`);
}
