import "server-only";
import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { contains } from "@/db/contains";
import { category, customer, device, expense, location, model, repairTicket, shipment, testTemplate } from "@/db/schema";
import { listItems } from "@/lib/inventory";
import { DEVICE_KIND, EXPENSE_CATEGORY, LOCATION_KIND_LABEL, money, MARKETPLACE, PO_STATUS, STATUS, TICKET_STATUS } from "@/lib/labels";
import { phoneDigits } from "@/lib/repairs";
import { listPurchases } from "@/lib/purchasing";
import { listTools } from "@/lib/tools";
import { codeKind, parseQuery, SEARCH_KINDS, SEARCH_LABEL, type SearchKind } from "@/lib/search-query";

export type SearchHit = { kind: SearchKind; href: string; title: string; sub: string; art: string | null; photo: string | null };
export type SearchGroup = { kind: SearchKind; label: string; hits: SearchHit[] };

type Ranked = SearchHit & { exact: boolean };

const same = (a: string | null | undefined, b: string) => !!a && a.trim().toUpperCase() === b.toUpperCase();
const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

/** Customers by name, email, code or phone digits. Contact details show only to Owners and Editors; deleted customers never match. */
async function customers(text: string, code: string | null, limit: number, isEditor: boolean): Promise<Ranked[]> {
  const digits = phoneDigits(text);
  const rows = await db
    .select()
    .from(customer)
    .where(and(isNull(customer.anonymizedAt), or(eq(customer.code, text.toUpperCase()), contains(customer.name, text), contains(customer.email, text), digits ? contains(customer.phoneDigits, digits) : undefined)))
    .orderBy(desc(customer.updatedAt))
    .limit(limit);
  return rows.map((c) => ({
    kind: "customer",
    href: `/store/customers/${c.code}`,
    title: c.name,
    sub: line(c.code, isEditor && (c.phone ?? c.email)),
    art: "phone",
    photo: null,
    exact: c.code === code || (!!digits && digits.length >= 7 && c.phoneDigits === digits) || same(c.email, text),
  }));
}

async function tickets(text: string, code: string | null, limit: number): Promise<Ranked[]> {
  const rows = await db
    .select({ code: repairTicket.code, status: repairTicket.status, issue: repairTicket.issue, name: customer.name, kind: device.kind, brand: device.brand, model: device.model })
    .from(repairTicket)
    .innerJoin(customer, eq(repairTicket.customerId, customer.id))
    .innerJoin(device, eq(repairTicket.deviceId, device.id))
    .where(or(eq(repairTicket.code, text.toUpperCase()), contains(repairTicket.issue, text), and(isNull(customer.anonymizedAt), contains(customer.name, text))))
    .orderBy(desc(repairTicket.createdAt))
    .limit(limit);
  return rows.map((t) => ({
    kind: "ticket",
    href: `/store/tickets/${t.code}`,
    title: [t.brand, t.model].filter(Boolean).join(" "),
    sub: line(t.code, t.name, TICKET_STATUS[t.status]?.label),
    art: DEVICE_KIND[t.kind]?.art ?? "box",
    photo: null,
    exact: t.code === code,
  }));
}

async function devices(text: string, limit: number): Promise<Ranked[]> {
  const rows = await db
    .select({ kind: device.kind, brand: device.brand, model: device.model, serial: device.serial, imei: device.imei, name: customer.name, code: customer.code })
    .from(device)
    .innerJoin(customer, eq(device.customerId, customer.id))
    .where(and(isNull(customer.anonymizedAt), or(contains(device.serial, text), contains(device.imei, text), contains(device.model, text), contains(device.brand, text))))
    .orderBy(desc(device.createdAt))
    .limit(limit);
  return rows.map((d) => ({
    kind: "device",
    href: `/store/customers/${d.code}`,
    title: [d.brand, d.model].filter(Boolean).join(" "),
    sub: line(d.serial && `S/N ${d.serial}`, d.imei && `IMEI ${d.imei}`, d.name),
    art: DEVICE_KIND[d.kind]?.art ?? "box",
    photo: null,
    exact: same(d.serial, text) || same(d.imei, text.replace(/\s/g, "")),
  }));
}

/** Expenses by vendor or description. The Budget is for Owners and Editors, so Viewers never get these. */
async function expenses(text: string, limit: number): Promise<Ranked[]> {
  const rows = await db.select().from(expense).where(or(contains(expense.vendor, text), contains(expense.description, text))).orderBy(desc(expense.spentAt)).limit(limit);
  return rows.map((e) => ({
    kind: "expense",
    href: `/budget/expenses/${e.id}`,
    title: e.vendor,
    sub: line(money(e.amountCents), e.description, EXPENSE_CATEGORY[e.category], e.spentAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })),
    art: "box",
    photo: null,
    exact: false,
  }));
}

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
export async function search(raw: string, perKind = 5, isEditor = false): Promise<SearchGroup[]> {
  const { kind, text } = parseQuery(raw);
  if (!text) return [];
  const limit = kind ? 20 : perKind;
  const code = codeKind(text);
  const codeFor = (k: SearchKind) => (code?.kind === k ? code.code : null);
  const want = (k: SearchKind) => !kind || kind === k;

  const runs: Record<SearchKind, () => Promise<Ranked[]>> = {
    ticket: () => tickets(text, codeFor("ticket"), limit),
    customer: () => customers(text, codeFor("customer"), limit, isEditor),
    device: () => devices(text, limit),
    expense: () => (isEditor ? expenses(text, limit) : Promise.resolve([])),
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
