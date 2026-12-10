"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { event, item, location, LOCATION_KINDS, LOCATION_LAYOUTS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getLocationByCode, listLocations, locationLabel, nextLocationCode } from "@/lib/inventory";
import { createProblem, defaultLayout, moveProblem, reorder, subtreeIds } from "@/lib/location-rules";
import { PhotoError, removeLocationPhotos, saveLocationPhoto } from "@/lib/photos";
import { assertUser } from "@/lib/session";

export type LocFormState = { error?: string; saved?: boolean } | undefined;

const parentField = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().nullable());

const LocInput = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(60),
  kind: z.enum(LOCATION_KINDS),
  layout: z.enum(LOCATION_LAYOUTS).optional(),
  columns: z.coerce.number().int().min(1, "Use 1 to 8 per row.").max(8, "Use 1 to 8 per row."),
  notes: z.string().trim().max(500, "Keep the note under 500 characters.").transform((s) => s || null),
});

function readLoc(form: FormData) {
  return LocInput.safeParse({
    name: form.get("name"),
    kind: form.get("kind") ?? "other",
    layout: form.get("layout") || undefined,
    columns: form.get("columns") || 4,
    notes: form.get("notes") ?? "",
  });
}

function photoFrom(form: FormData) {
  const f = form.get("photo");
  return f instanceof File && f.size > 0 ? f : null;
}

export async function createLocationAction(_prev: LocFormState, form: FormData): Promise<LocFormState> {
  const user = await assertUser("editor");
  const parsed = readLoc(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const parent = parentField.safeParse(form.get("parentId"));
  if (!parent.success) return { error: "Choose where it goes." };
  const parentId = parent.data;
  const all = await listLocations();
  const problem = createProblem(all, parentId);
  if (problem) return { error: problem };

  const { layout, ...rest } = parsed.data;
  const sort = all.filter((l) => l.parentId === parentId).length;
  const [created] = await db
    .insert(location)
    .values({ ...rest, layout: layout ?? defaultLayout(rest.kind), parentId, code: nextLocationCode(), sort })
    .returning({ id: location.id });
  const file = photoFrom(form);
  if (file) {
    try {
      await saveLocationPhoto(file, created.id, user.id);
    } catch (e) {
      revalidatePath("/locations", "layout");
      if (e instanceof PhotoError) return { error: `Added, but the photo didn't save: ${e.message}` };
      throw e;
    }
  }
  revalidatePath("/locations", "layout");
  return { saved: true };
}

export async function updateLocationAction(code: string, _prev: LocFormState, form: FormData): Promise<LocFormState> {
  const user = await assertUser("editor");
  const loc = await getLocationByCode(code);
  if (!loc) return { error: "That location no longer exists." };
  const parsed = readLoc(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { layout, ...rest } = parsed.data;
  await db.update(location).set({ ...rest, layout: layout ?? loc.layout }).where(eq(location.id, loc.id));

  if (form.get("removePhoto") === "on") await removeLocationPhotos(loc.id);
  const file = photoFrom(form);
  if (file) {
    try {
      await saveLocationPhoto(file, loc.id, user.id);
    } catch (e) {
      revalidatePath("/locations", "layout");
      if (e instanceof PhotoError) return { error: e.message };
      throw e;
    }
  }
  revalidatePath("/locations", "layout");
  return { saved: true };
}

/** Move a location, and everything inside it, under a new parent (or to the top level). */
export async function moveLocationAction(code: string, _prev: LocFormState, form: FormData): Promise<LocFormState> {
  const user = await assertUser("editor");
  const loc = await getLocationByCode(code);
  if (!loc) return { error: "That location no longer exists." };
  const parent = parentField.safeParse(form.get("parentId"));
  if (!parent.success) return { error: "Choose where it goes." };
  const to = parent.data;
  if ((loc.parentId ?? null) === to) return { error: "It's already there." };

  const all = await listLocations();
  const problem = moveProblem(all, loc.id, to);
  if (problem) return { error: problem };

  const from = locationLabel(all, loc.parentId) || "the top level";
  const sort = all.filter((l) => l.parentId === to).length;
  const moved = all.map((l) => (l.id === loc.id ? { ...l, parentId: to } : l));
  const toLabel = locationLabel(moved, to) || "the top level";
  const inside = await db
    .select({ id: item.id })
    .from(item)
    .where(inArray(item.locationId, subtreeIds(all, loc.id)));

  // One transaction: the box moves and every item inside gets its history line together.
  sqlite.transaction(() => {
    db.update(location).set({ parentId: to, sort }).where(eq(location.id, loc.id)).run();
    if (inside.length)
      db.insert(event)
        .values(inside.map((i) => ({ itemId: i.id, type: "moved", message: `Moved with ${loc.name} to ${toLabel}`, userId: user.id })))
        .run();
  })();
  await audit("location.moved", { userId: user.id, actor: user.username, target: loc.code, detail: { name: loc.name, from, to: toLabel, items: inside.length } });
  revalidatePath("/locations", "layout");
  return { saved: true };
}

/** Swap a location with its neighbour, so it's drawn one place earlier or later. */
export async function reorderLocationAction(code: string, step: -1 | 1) {
  await assertUser("editor");
  const loc = await getLocationByCode(code);
  if (!loc) return;
  const siblings = (await listLocations()).filter((l) => l.parentId === loc.parentId);
  const sorts = reorder(siblings, loc.id, step === -1 ? -1 : 1);
  sqlite.transaction(() => {
    for (const s of sorts) db.update(location).set({ sort: s.sort }).where(eq(location.id, s.id)).run();
  })();
  revalidatePath("/locations", "layout");
}

export async function deleteLocationAction(code: string) {
  const user = await assertUser("owner");
  const loc = await getLocationByCode(code);
  if (!loc) redirect("/locations");
  const child = await db.query.location.findFirst({ where: eq(location.parentId, loc.id) });
  const stored = await db.query.item.findFirst({ where: eq(item.locationId, loc.id) });
  if (child || stored) redirect(`/locations/${code}?deleteError=1`);
  await removeLocationPhotos(loc.id);
  await db.delete(location).where(eq(location.id, loc.id));
  await audit("location.deleted", { userId: user.id, actor: user.username, target: code, detail: { name: loc.name } });
  revalidatePath("/locations", "layout");
  redirect(loc.parentId ? `/locations/${(await db.query.location.findFirst({ where: eq(location.id, loc.parentId) }))?.code ?? ""}` : "/locations");
}
