"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { category, item, location } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getItemByTag, logEvent, nextItemTag } from "@/lib/inventory";
import { money, parseMoney, STATUS } from "@/lib/labels";
import { assertUser } from "@/lib/session";
import { MAX_PARTS, partOutCosts } from "@/lib/testing";

export type PartRow = { name: string; kind: string; categoryId: string; partNumber: string; marking: string; value: string };
export type PartOutState = { error?: string; rows?: PartRow[]; fields?: Record<string, string> } | undefined;

const GONE = ["parted_out", "sold", "scrapped", "used"];
const CHILD_STATUSES = ["in_stock", "received", "for_parts"] as const;

function readRows(form: FormData): PartRow[] {
  const g = (k: string) => form.getAll(k).map(String);
  const names = g("p_name"), kinds = g("p_kind"), cats = g("p_category"), pns = g("p_partNumber"), marks = g("p_marking"), vals = g("p_value");
  return names.slice(0, MAX_PARTS + 10).map((name, i) => ({
    name: name.slice(0, 200),
    kind: kinds[i] === "ic" ? "ic" : "part",
    categoryId: cats[i] ?? "",
    partNumber: (pns[i] ?? "").slice(0, 100),
    marking: (marks[i] ?? "").slice(0, 200),
    value: (vals[i] ?? "").slice(0, 20),
  }));
}

const Row = z.object({
  name: z.string().trim().min(1).max(120, "Keep each part name under 120 characters."),
  kind: z.enum(["part", "ic"]),
  categoryId: z.union([z.literal(""), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)),
  partNumber: z.string().trim().max(60, "Keep part numbers under 60 characters.").transform((s) => s || null),
  marking: z.string().trim().max(120, "Keep chip markings under 120 characters.").transform((s) => s || null),
  value: z.string().trim().max(12),
});

export async function partOutAction(tag: string, _prev: PartOutState, form: FormData): Promise<PartOutState> {
  const user = await assertUser("editor");
  const rows = readRows(form);
  const fields = { status: String(form.get("status") ?? ""), locationId: String(form.get("locationId") ?? ""), finish: form.get("finish") ? "on" : "" };
  const fail = (error: string): PartOutState => ({ error, rows, fields });

  const row = await getItemByTag(tag);
  if (!row) return fail("That item no longer exists.");
  const parent = row.item;
  if (GONE.includes(parent.status)) return fail(`${parent.tag} is already ${STATUS[parent.status]?.label.toLowerCase()}.`);

  const parts: (z.infer<typeof Row> & { valueCents: number })[] = [];
  for (const r of rows) {
    if (!r.name.trim()) continue; // blank rows are dropped
    const p = Row.safeParse(r);
    if (!p.success) return fail(p.error.issues[0].message);
    const valueCents = p.data.value ? parseMoney(p.data.value) : 0;
    if (valueCents === null) return fail(`The value for "${p.data.name}" should look like 12.50.`);
    parts.push({ ...p.data, valueCents });
  }
  if (!parts.length) return fail("Add at least one part.");
  if (parts.length > MAX_PARTS) return fail(`Part out up to ${MAX_PARTS} parts at a time.`);

  const status = z.enum(CHILD_STATUSES).safeParse(fields.status);
  if (!status.success) return fail("Pick where the new parts go.");
  const locationId = fields.locationId ? Number(fields.locationId) : null;
  if (locationId !== null && (!Number.isInteger(locationId) || !(await db.query.location.findFirst({ where: eq(location.id, locationId) })))) return fail("That location no longer exists.");
  const catIds = [...new Set(parts.map((p) => p.categoryId).filter((x): x is number => x !== null))];
  if (catIds.length && (await db.select({ id: category.id }).from(category).where(inArray(category.id, catIds))).length !== catIds.length) return fail("A category you picked no longer exists.");
  const finish = fields.finish === "on";

  // One transaction: every part gets its tag and cost, and the parent changes, together or not at all.
  // The cost is worked out here, inside the transaction, from what earlier parts already carry.
  const result = sqlite.transaction(() => {
    const p = db.select().from(item).where(eq(item.id, parent.id)).get();
    if (!p || GONE.includes(p.status)) return null;
    const already = db.select({ c: sql<number>`coalesce(sum(${item.costCents}), 0)` }).from(item).where(eq(item.parentId, p.id)).get();
    const { pool, costs } = partOutCosts(p.costCents, Number(already?.c ?? 0), parts.map((x) => x.valueCents));
    const created = parts.map((x, i) =>
      db
        .insert(item)
        .values({
          tag: nextItemTag(),
          name: x.name,
          partNumber: x.partNumber,
          notes: x.marking ? `Marking: ${x.marking}` : null,
          categoryId: x.categoryId,
          parentId: p.id,
          locationId,
          status: status.data,
          testResult: "untested",
          quantity: 1,
          costCents: costs[i],
          createdBy: user.id,
        })
        .returning({ id: item.id, tag: item.tag, name: item.name, costCents: item.costCents })
        .get(),
    );
    if (finish) db.update(item).set({ status: "parted_out", updatedAt: new Date() }).where(eq(item.id, p.id)).run();
    return { created, pool, before: p.status };
  })();
  if (!result) return fail(`${parent.tag} was changed by someone else. Reload and try again.`);

  for (const c of result.created) await logEvent(c.id, "created", `Pulled from ${parent.name} (${parent.tag}), cost ${money(c.costCents)}`, user.id, { parent: parent.tag });
  await logEvent(parent.id, "parted_out", `Parted out into ${result.created.length} part${result.created.length === 1 ? "" : "s"}: ${result.created.map((c) => c.tag).join(", ")}`, user.id, { children: result.created.map((c) => c.tag) });
  if (finish) await logEvent(parent.id, "status", `Status: ${STATUS[result.before]?.label} → ${STATUS.parted_out.label}`, user.id);
  await audit("item.parted_out", { userId: user.id, actor: user.username, target: parent.tag, detail: { parts: result.created.length, splitCents: result.pool } });

  revalidatePath(`/items/${parent.tag}`);
  revalidatePath("/items");
  redirect(`/items/${parent.tag}?partedOut=${result.created.map((c) => c.tag).join(",")}`);
}
