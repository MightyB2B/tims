import "server-only";
import { and, asc, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { contains } from "@/db/contains";
import { location, photo, purchaseLine, purchaseOrder, tool } from "@/db/schema";
import { TOOL_RE } from "@/lib/inventory";

export type Tool = typeof tool.$inferSelect;
export type ToolView = "active" | "retired" | "all";

/** Tools for the register: newest first, optionally filtered by text and whether they're retired. */
export async function listTools(f: { q?: string; view?: ToolView; limit?: number } = {}) {
  const where = [];
  if (f.view === "active" || !f.view) where.push(isNull(tool.retiredAt));
  if (f.view === "retired") where.push(isNotNull(tool.retiredAt));
  if (f.q) {
    const q = f.q.slice(0, 80);
    where.push(or(contains(tool.code, q), contains(tool.name, q), contains(tool.brand, q), contains(tool.serial, q), contains(tool.notes, q)));
  }
  return db
    .select({ tool, locationName: location.name })
    .from(tool)
    .leftJoin(location, eq(tool.locationId, location.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(tool.acquiredAt), desc(tool.id))
    .limit(f.limit ?? 300);
}

export async function getTool(code: string) {
  if (!TOOL_RE.test(code)) return null;
  const t = await db.query.tool.findFirst({ where: eq(tool.code, code) });
  if (!t) return null;
  const [bought, photos] = await Promise.all([
    t.purchaseLineId
      ? db
          .select({ number: purchaseOrder.number, marketplace: purchaseOrder.marketplace, seller: purchaseOrder.seller, orderedAt: purchaseOrder.orderedAt })
          .from(purchaseLine)
          .innerJoin(purchaseOrder, eq(purchaseLine.poId, purchaseOrder.id))
          .where(eq(purchaseLine.id, t.purchaseLineId))
          .get()
      : undefined,
    db.select({ id: photo.id }).from(photo).where(eq(photo.toolId, t.id)).orderBy(asc(photo.createdAt)),
  ]);
  return { tool: t, bought: bought ?? null, photos: photos.map((p) => p.id) };
}
