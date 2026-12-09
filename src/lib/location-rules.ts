/** Pure rules for the location tree, kept free of the database so they can be unit-tested. */
import { BOX_KINDS, type LocationLayout } from "./location-kinds";

type Node = { id: number; parentId: number | null };

/** Deepest a location can sit: Room › Shelving › Shelf › Box › Box … is plenty for a small shop. */
export const MAX_LOCATION_DEPTH = 12;

export function isBoxKind(kind: string) {
  return (BOX_KINDS as readonly string[]).includes(kind);
}

/** Only shelving units are drawn as rows by default. Everything else is a loose pile of cards. */
export function defaultLayout(kind: string): LocationLayout {
  return kind === "shelving" ? "rows" : "loose";
}

/** Ids of `rootId` and everything nested inside it. */
export function subtreeIds(all: Node[], rootId: number) {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) for (const l of all) if (l.parentId === ids[i]) ids.push(l.id);
  return ids;
}

/** How many levels a location sits below the top (top level is 1). */
export function depthOf(all: Node[], id: number | null) {
  const byId = new Map(all.map((l) => [l.id, l]));
  let depth = 0;
  for (let cur = id == null ? undefined : byId.get(id); cur && depth <= all.length; cur = cur.parentId == null ? undefined : byId.get(cur.parentId)) depth++;
  return depth;
}

/** How many levels a subtree spans: 1 for a location with nothing inside it. */
function heightOf(all: Node[], id: number): number {
  const kids = all.filter((l) => l.parentId === id);
  return 1 + (kids.length ? Math.max(...kids.map((k) => heightOf(all, k.id))) : 0);
}

/** Why `id` can't be moved into `newParentId` (null means the top level), or null if it can. */
export function moveProblem(all: Node[], id: number, newParentId: number | null): string | null {
  if (newParentId == null) return null;
  if (newParentId === id) return "A location can't go inside itself.";
  if (!all.some((l) => l.id === newParentId)) return "That location no longer exists.";
  if (subtreeIds(all, id).includes(newParentId)) return "That's inside the one you're moving. Move it somewhere else first.";
  if (depthOf(all, newParentId) + heightOf(all, id) > MAX_LOCATION_DEPTH) return `Locations can only be nested ${MAX_LOCATION_DEPTH} deep.`;
  return null;
}

/** Where to put a new location under `parentId`, checking the depth limit. */
export function createProblem(all: Node[], parentId: number | null): string | null {
  if (parentId == null) return null;
  if (!all.some((l) => l.id === parentId)) return "That location no longer exists.";
  if (depthOf(all, parentId) + 1 > MAX_LOCATION_DEPTH) return `Locations can only be nested ${MAX_LOCATION_DEPTH} deep.`;
  return null;
}

/**
 * New sort values for siblings after moving `id` one step earlier (-1) or later (+1).
 * Returns every sibling with its new sort, so gaps or duplicates from older data get tidied too.
 */
export function reorder<T extends { id: number; sort: number; name: string }>(siblings: T[], id: number, step: -1 | 1) {
  const list = [...siblings].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const i = list.findIndex((s) => s.id === id);
  const j = i + step;
  if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
  return list.map((s, sort) => ({ id: s.id, sort }));
}
