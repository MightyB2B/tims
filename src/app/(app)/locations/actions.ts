"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { item, location, LOCATION_KINDS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getLocationByCode, nextLocationCode } from "@/lib/inventory";
import { assertUser } from "@/lib/session";

export type LocFormState = { error?: string } | undefined;

const LocInput = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(60),
  kind: z.enum(LOCATION_KINDS),
  parentId: z.coerce.number().int().positive().nullable(),
  columns: z.coerce.number().int().min(1).max(8),
});

export async function createLocationAction(_prev: LocFormState, form: FormData): Promise<LocFormState> {
  await assertUser("editor");
  const parsed = LocInput.safeParse({
    name: form.get("name"),
    kind: form.get("kind") ?? "other",
    parentId: form.get("parentId") || null,
    columns: form.get("columns") || 4,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { parentId } = parsed.data;
  if (parentId && !(await db.query.location.findFirst({ where: eq(location.id, parentId) }))) return { error: "That parent location no longer exists." };
  const siblings = await db.select({ id: location.id }).from(location).where(parentId ? eq(location.parentId, parentId) : undefined);
  await db.insert(location).values({ ...parsed.data, code: nextLocationCode(), sort: siblings.length });
  revalidatePath("/locations");
  return undefined;
}

export async function updateLocationAction(code: string, _prev: LocFormState, form: FormData): Promise<LocFormState> {
  await assertUser("editor");
  const loc = await getLocationByCode(code);
  if (!loc) return { error: "That location no longer exists." };
  const parsed = LocInput.safeParse({ name: form.get("name"), kind: form.get("kind"), parentId: loc.parentId, columns: form.get("columns") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  await db.update(location).set({ name: parsed.data.name, kind: parsed.data.kind, columns: parsed.data.columns }).where(eq(location.id, loc.id));
  revalidatePath(`/locations/${code}`);
  return undefined;
}

export async function deleteLocationAction(code: string) {
  const user = await assertUser("owner");
  const loc = await getLocationByCode(code);
  if (!loc) redirect("/locations");
  const child = await db.query.location.findFirst({ where: eq(location.parentId, loc.id) });
  const stored = await db.query.item.findFirst({ where: eq(item.locationId, loc.id) });
  if (child || stored) redirect(`/locations/${code}?deleteError=1`);
  await db.delete(location).where(eq(location.id, loc.id));
  await audit("location.deleted", { userId: user.id, actor: user.username, target: code, detail: { name: loc.name } });
  revalidatePath("/locations");
  redirect(loc.parentId ? `/locations/${(await db.query.location.findFirst({ where: eq(location.id, loc.parentId) }))?.code ?? ""}` : "/locations");
}
