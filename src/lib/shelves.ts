import "server-only";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { category, item, location } from "@/db/schema";
import type { ShelfBox } from "@/components/shelf";
import { eq } from "drizzle-orm";

type Loc = typeof location.$inferSelect;

/** All descendant location ids of `root`, including itself. */
export function subtreeIds(all: Loc[], rootId: number) {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) for (const l of all) if (l.parentId === ids[i]) ids.push(l.id);
  return ids;
}

/** Build shelf boxes for the given child locations, counting everything stored anywhere inside each. */
export async function shelfBoxes(all: Loc[], children: Loc[]): Promise<ShelfBox[]> {
  const groups = children.map((c) => ({ c, ids: subtreeIds(all, c.id) }));
  const allIds = groups.flatMap((g) => g.ids);
  const stored = allIds.length
    ? await db
        .select({ locationId: item.locationId, photo: item.coverPhotoId, art: category.art })
        .from(item)
        .leftJoin(category, eq(item.categoryId, category.id))
        .where(inArray(item.locationId, allIds))
        .orderBy(desc(item.updatedAt))
    : [];
  return groups.map(({ c, ids }) => {
    const set = new Set(ids);
    const inside = stored.filter((s) => s.locationId && set.has(s.locationId));
    return { code: c.code, name: c.name, count: inside.length, thumbs: inside.slice(0, 6).map((s) => ({ photo: s.photo, art: s.art })) };
  });
}
