import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { category, item, location } from "@/db/schema";
import type { ShelfBox } from "@/components/shelf";
import { subtreeIds } from "@/lib/location-rules";

type Loc = typeof location.$inferSelect;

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
    return { code: c.code, name: c.name, kind: c.kind, photo: c.photoId, count: inside.length, thumbs: inside.slice(0, 6).map((s) => ({ photo: s.photo, art: s.art })) };
  });
}
