import "server-only";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { contains } from "@/db/contains";
import { category, counter, event, item, location, model as modelTable, photo } from "@/db/schema";
import { env } from "@/lib/env";

/* ───────── identifiers ───────── */

function nextNumber(name: string): number {
  // better-sqlite3 is synchronous, so this runs atomically.
  const row = db
    .insert(counter)
    .values({ name, value: 1 })
    .onConflictDoUpdate({ target: counter.name, set: { value: sql`${counter.value} + 1` } })
    .returning({ value: counter.value })
    .get();
  return row.value;
}

export function nextItemTag() {
  return `${env.tagPrefix}-${String(nextNumber("item")).padStart(5, "0")}`;
}

export function nextPurchaseNumber() {
  return `PO-${String(nextNumber("purchase")).padStart(4, "0")}`;
}

export function nextLocationCode() {
  return `L-${String(nextNumber("location")).padStart(4, "0")}`;
}

export function nextToolCode() {
  return `TL-${String(nextNumber("tool")).padStart(4, "0")}`;
}

export function nextCustomerCode() {
  return `CU-${String(nextNumber("customer")).padStart(4, "0")}`;
}

export function nextTicketCode() {
  return `RT-${String(nextNumber("ticket")).padStart(4, "0")}`;
}

export const TAG_RE = /^[A-Z0-9]{1,12}-\d{1,9}$/;
export const LOC_RE = /^L-\d{1,9}$/;
export const PO_RE = /^PO-\d{1,9}$/;
export const TOOL_RE = /^TL-\d{1,9}$/;
export const CUSTOMER_RE = /^CU-\d{1,9}$/;
export const TICKET_RE = /^RT-\d{1,9}$/;

/* ───────── reads ───────── */

export type ItemCard = Awaited<ReturnType<typeof listItems>>[number];

const cardColumns = {
  id: item.id,
  tag: item.tag,
  name: item.name,
  brand: item.brand,
  model: item.model,
  partNumber: item.partNumber,
  serial: item.serial,
  status: item.status,
  testResult: item.testResult,
  costCents: item.costCents,
  quantity: item.quantity,
  coverPhotoId: item.coverPhotoId,
  parentId: item.parentId,
  locationId: item.locationId,
  updatedAt: item.updatedAt,
  art: category.art,
  categoryName: category.name,
  locationName: location.name,
  locationCode: location.code,
};

export async function listItems(f: { q?: string; status?: string; categoryId?: number; locationId?: number; parentId?: number; limit?: number } = {}) {
  const where = [];
  if (f.status) where.push(eq(item.status, f.status as (typeof item.$inferSelect)["status"]));
  if (f.categoryId) where.push(eq(item.categoryId, f.categoryId));
  if (f.locationId) where.push(eq(item.locationId, f.locationId));
  if (f.parentId) where.push(eq(item.parentId, f.parentId));
  if (f.q) {
    const q = f.q.slice(0, 80);
    const cols = [item.name, item.tag, item.brand, item.model, item.partNumber, item.serial, item.notes, category.name, modelTable.name, modelTable.modelNumber];
    where.push(or(...cols.map((c) => contains(c, q))));
  }
  return db
    .select(cardColumns)
    .from(item)
    .leftJoin(category, eq(item.categoryId, category.id))
    .leftJoin(location, eq(item.locationId, location.id))
    .leftJoin(modelTable, eq(item.modelId, modelTable.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(item.updatedAt))
    .limit(f.limit ?? 300);
}

export async function getItemByTag(tag: string) {
  if (!TAG_RE.test(tag)) return null;
  const row = await db
    .select({ item, art: category.art, categoryName: category.name })
    .from(item)
    .leftJoin(category, eq(item.categoryId, category.id))
    .where(eq(item.tag, tag))
    .get();
  return row ?? null;
}

export async function getItemById(id: number) {
  return (await db.query.item.findFirst({ where: eq(item.id, id) })) ?? null;
}

export async function itemPhotos(itemId: number) {
  return db.select().from(photo).where(eq(photo.itemId, itemId)).orderBy(asc(photo.createdAt));
}

export async function itemEvents(itemId: number) {
  return db.select().from(event).where(eq(event.itemId, itemId)).orderBy(desc(event.at), desc(event.id)).limit(50);
}

/**
 * A pulled part inherits its parent's history: the ancestors' events up to the moment the part
 * was created, labelled with where they happened.
 */
export async function inheritedEvents(chain: { id: number; tag: string }[], until: Date) {
  if (!chain.length) return [];
  const rows = await db
    .select()
    .from(event)
    .where(and(inArray(event.itemId, chain.map((c) => c.id)), sql`${event.at} <= ${until.getTime()}`))
    .orderBy(desc(event.at), desc(event.id))
    .limit(50);
  const tagOf = new Map(chain.map((c) => [c.id, c.tag]));
  return rows.map((e) => ({ ...e, from: tagOf.get(e.itemId) ?? null }));
}

/** Root-first chain of ancestors, for "parted out from …" breadcrumbs. */
export async function ancestors(parentId: number | null) {
  const chain: { id: number; tag: string; name: string }[] = [];
  let cur = parentId;
  for (let i = 0; cur && i < 20; i++) {
    const p = await db.query.item.findFirst({ where: eq(item.id, cur), columns: { id: true, tag: true, name: true, parentId: true } });
    if (!p) break;
    chain.unshift({ id: p.id, tag: p.tag, name: p.name });
    cur = p.parentId;
  }
  return chain;
}

export async function childCounts(ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const rows = await db
    .select({ parentId: item.parentId, n: sql<number>`count(*)` })
    .from(item)
    .where(inArray(item.parentId, ids))
    .groupBy(item.parentId);
  return new Map(rows.map((r) => [r.parentId!, Number(r.n)]));
}

export async function listCategories() {
  return db.select().from(category).orderBy(asc(category.name));
}

export async function listLocations() {
  return db.select().from(location).orderBy(asc(location.sort), asc(location.name));
}

export async function getLocationByCode(code: string) {
  if (!LOC_RE.test(code)) return null;
  return (await db.query.location.findFirst({ where: eq(location.code, code) })) ?? null;
}

export function locationPath(all: (typeof location.$inferSelect)[], id: number | null) {
  const byId = new Map(all.map((l) => [l.id, l]));
  const path: (typeof location.$inferSelect)[] = [];
  let cur = id ? byId.get(id) : undefined;
  for (let i = 0; cur && i < 20; i++) {
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

export function locationLabel(all: (typeof location.$inferSelect)[], id: number | null) {
  return locationPath(all, id).map((l) => l.name).join(" › ");
}

export async function topLocations() {
  return db.select().from(location).where(isNull(location.parentId)).orderBy(asc(location.sort), asc(location.name));
}

/* ───────── history ───────── */

export async function logEvent(itemId: number, type: string, message: string, userId: string | null, data?: Record<string, unknown>) {
  await db.insert(event).values({ itemId, type, message, userId, data: data ? JSON.stringify(data) : null });
}
