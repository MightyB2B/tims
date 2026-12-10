import "server-only";
import { asc, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { contains } from "@/db/contains";
import { category, location, model, shipment, testTemplate } from "@/db/schema";
import { listItems } from "@/lib/inventory";
import { LOCATION_KIND_LABEL, MARKETPLACE, PO_STATUS, STATUS } from "@/lib/labels";
import { listPurchases } from "@/lib/purchasing";
import { listTools } from "@/lib/tools";
import { codeKind, parseQuery, SEARCH_KINDS, SEARCH_LABEL, type SearchKind } from "@/lib/search-query";

export type SearchHit = { kind: SearchKind; href: string; title: string; sub: string; art: string | null; photo: string | null };
export type SearchGroup = { kind: SearchKind; label: string; hits: SearchHit[] };

type Ranked = SearchHit & { exact: boolean };

const same = (a: string | null | undefined, b: string) => !!a && a.trim().toUpperCase() === b.toUpperCase();
const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

async function items(text: string, code: string | null, limit: number): Promise<Ranked[]> {
  const rows = await listItems({ q: text, limit });
  return rows.map((i) => ({
    kind: "item",
    href: `/items/${i.tag}`,
    title: i.name,
    sub: line(i.tag, i.partNumber, i.serial && `S/N ${i.serial}`, STATUS[i.status]?.label),
    art: i.art,
    photo: i.coverPhotoId,
    exact: i.tag === code || same(i.serial, text) || same(i.partNumber, text),
  }));
}

async function purchases(text: string, code: string | null, limit: number): Promise<Ranked[]> {
  const [cards, tracked] = await Promise.all([
    listPurchases({ q: text, limit }),
    db.select({ poId: shipment.poId }).from(shipment).where(sql`upper(${shipment.trackingNumber}) = ${text.toUpperCase()}`),
  ]);
  const byTracking = new Set(tracked.map((t) => t.poId));
  return cards.map((c) => ({
    kind: "purchase",
    href: `/purchases/${c.po.number}`,
    title: c.title + (c.more ? ` +${c.more} more` : ""),
    sub: line(c.po.number, MARKETPLACE[c.po.marketplace], c.po.seller, c.po.orderRef && `#${c.po.orderRef}`, PO_STATUS[c.po.status]?.label),
    art: c.art,
    photo: c.photo,
    exact: c.po.number === code || same(c.po.orderRef, text) || byTracking.has(c.po.id),
  }));
}

async function tools(text: string, code: string | null, limit: number): Promise<Ranked[]> {
  const rows = await listTools({ q: text, view: "all", limit });
  return rows.map(({ tool: t, locationName }) => ({
    kind: "tool",
    href: `/tools/${t.code}`,
    title: t.name,
    sub: line(t.code, t.brand, t.serial && `S/N ${t.serial}`, t.retiredAt ? "Retired" : locationName),
    art: "tool",
    photo: t.coverPhotoId,
    exact: t.code === code || same(t.serial, text),
  }));
}

async function locations(text: string, code: string | null, limit: number): Promise<Ranked[]> {
  const rows = await db
    .select()
    .from(location)
    .where(or(contains(location.name, text), contains(location.code, text)))
    .orderBy(asc(location.name))
    .limit(limit);
  return rows.map((l) => ({
    kind: "location",
    href: `/locations/${l.code}`,
    title: l.name,
    sub: line(l.code, LOCATION_KIND_LABEL[l.kind]),
    art: "box",
    photo: null,
    exact: l.code === code,
  }));
}

async function models(text: string, limit: number): Promise<Ranked[]> {
  const rows = await db
    .select({ id: model.id, brand: model.brand, name: model.name, modelNumber: model.modelNumber, art: category.art, categoryName: category.name })
    .from(model)
    .leftJoin(category, eq(model.categoryId, category.id))
    .where(or(contains(model.brand, text), contains(model.name, text), contains(model.modelNumber, text), contains(model.notes, text)))
    .orderBy(asc(model.brand), asc(model.name))
    .limit(limit);
  return rows.map((m) => ({
    kind: "model",
    href: `/models/${m.id}`,
    title: [m.brand, m.name].filter(Boolean).join(" "),
    sub: line(m.modelNumber, m.categoryName, "Model"),
    art: m.art,
    photo: null,
    exact: same(m.modelNumber, text),
  }));
}

async function checklists(text: string, limit: number): Promise<Ranked[]> {
  const rows = await db.select({ id: testTemplate.id, name: testTemplate.name }).from(testTemplate).where(contains(testTemplate.name, text)).orderBy(asc(testTemplate.name)).limit(limit);
  return rows.map((t) => ({ kind: "checklist", href: `/testing/checklists/${t.id}`, title: t.name, sub: "Test checklist", art: "board", photo: null, exact: false }));
}

/**
 * Searches every kind of record, or just one when the text starts with a prefix such as "po:".
 * Groups that hold an exact match (a code, serial, order or tracking number) come first, with that match at the top.
 */
export async function search(raw: string, perKind = 5): Promise<SearchGroup[]> {
  const { kind, text } = parseQuery(raw);
  if (!text) return [];
  const limit = kind ? 20 : perKind;
  const code = codeKind(text);
  const codeFor = (k: SearchKind) => (code?.kind === k ? code.code : null);
  const want = (k: SearchKind) => !kind || kind === k;

  const runs: Record<SearchKind, () => Promise<Ranked[]>> = {
    item: () => items(text, codeFor("item"), limit),
    purchase: () => purchases(text, codeFor("purchase"), limit),
    tool: () => tools(text, codeFor("tool"), limit),
    location: () => locations(text, codeFor("location"), limit),
    model: () => models(text, limit),
    checklist: () => checklists(text, limit),
  };
  const kinds = SEARCH_KINDS.filter(want);
  const results = await Promise.all(kinds.map((k) => runs[k]()));

  const groups = kinds
    .map((k, i) => {
      const hits = [...results[i]].sort((a, b) => Number(b.exact) - Number(a.exact));
      return { kind: k, label: SEARCH_LABEL[k], exact: hits.some((h) => h.exact), hits };
    })
    .filter((g) => g.hits.length);
  groups.sort((a, b) => Number(b.exact) - Number(a.exact)); // stable, so the usual order holds otherwise
  return groups.map((g) => ({ kind: g.kind, label: g.label, hits: g.hits.map((h) => ({ kind: h.kind, href: h.href, title: h.title, sub: h.sub, art: h.art, photo: h.photo })) }));
}
