import "server-only";
import { and, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db, sqlite } from "@/db";
import { category, item, purchaseLine } from "@/db/schema";
import { itemProfit, rollup, type ProfitNode } from "@/lib/selling";

const NODE_SQL = `id, parent_id AS parentId, status, cost_cents AS costCents, sold_cents AS soldCents,
  sale_fees_cents AS saleFeesCents, postage_cents AS postageCents`;

/** An item and everything pulled from it, any number of levels deep. */
export function familyNodes(rootIds: number[]): ProfitNode[] {
  if (!rootIds.length) return [];
  const marks = rootIds.map(() => "?").join(",");
  // UNION (not UNION ALL) stops a bad loop in the data from running forever.
  return sqlite
    .prepare(
      `WITH RECURSIVE fam(id) AS (SELECT id FROM item WHERE id IN (${marks}) UNION SELECT item.id FROM item JOIN fam ON item.parent_id = fam.id)
       SELECT ${NODE_SQL} FROM item WHERE id IN (SELECT id FROM fam)`,
    )
    .all(...rootIds) as ProfitNode[];
}

export function familyRollup(itemId: number) {
  return rollup(familyNodes([itemId]));
}

/** Everything that came on a purchase order, and everything later pulled from it. */
export async function purchaseRollup(poId: number) {
  const roots = await db.select({ id: item.id }).from(item).innerJoin(purchaseLine, eq(item.purchaseLineId, purchaseLine.id)).where(eq(purchaseLine.poId, poId));
  return rollup(familyNodes(roots.map((r) => r.id)));
}

/** Sales since a moment, for the dashboard. */
export async function salesSince(since: Date) {
  const rows = await db
    .select({ status: item.status, costCents: item.costCents, soldCents: item.soldCents, saleFeesCents: item.saleFeesCents, postageCents: item.postageCents })
    .from(item)
    .where(and(eq(item.status, "sold"), isNotNull(item.soldAt), gte(item.soldAt, since)));
  let revenue = 0;
  let profit = 0;
  for (const r of rows) {
    revenue += r.soldCents ?? 0;
    profit += itemProfit(r) ?? 0;
  }
  return { count: rows.length, revenueCents: revenue, profitCents: profit };
}

export async function recentSales(limit = 6) {
  const rows = await db
    .select({
      tag: item.tag,
      name: item.name,
      status: item.status,
      costCents: item.costCents,
      soldCents: item.soldCents,
      saleFeesCents: item.saleFeesCents,
      postageCents: item.postageCents,
      soldAt: item.soldAt,
      soldOn: item.soldOn,
      coverPhotoId: item.coverPhotoId,
      art: category.art,
    })
    .from(item)
    .leftJoin(category, eq(item.categoryId, category.id))
    .where(and(eq(item.status, "sold"), isNotNull(item.soldAt)))
    .orderBy(desc(item.soldAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, profitCents: itemProfit(r) }));
}

/** Item counts by status, for the dashboard's pipeline strip. */
export async function statusCounts() {
  const rows = sqlite.prepare("SELECT status, count(*) AS n, coalesce(sum(cost_cents), 0) AS cents FROM item GROUP BY status").all() as { status: string; n: number; cents: number }[];
  return new Map(rows.map((r) => [r.status, { n: Number(r.n), cents: Number(r.cents) }]));
}

export async function listedItems(limit = 8) {
  return db
    .select({ tag: item.tag, name: item.name, askingCents: item.askingCents, costCents: item.costCents, coverPhotoId: item.coverPhotoId, art: category.art })
    .from(item)
    .leftJoin(category, eq(item.categoryId, category.id))
    .where(inArray(item.status, ["listed"]))
    .orderBy(desc(item.updatedAt))
    .limit(limit);
}
