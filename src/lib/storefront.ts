import "server-only";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { contains } from "@/db/contains";
import { category, customer, device, item, photo, purchaseLine, purchaseOrder, repairTicket, setting, ticketEvent, ticketPart, ticketPayment, user } from "@/db/schema";
import { CUSTOMER_RE, TICKET_RE } from "@/lib/inventory";
import { OPEN_STATUSES, phoneDigits, ticketTotals, type TicketStatus } from "@/lib/repairs";

export type Customer = typeof customer.$inferSelect;
export type Device = typeof device.$inferSelect;
export type Ticket = typeof repairTicket.$inferSelect;

/** Strip contact details for someone who isn't allowed to see them (Viewers). */
export function redact<T extends Pick<Customer, "phone" | "email" | "address">>(c: T, canSee: boolean): T {
  return canSee ? c : { ...c, phone: null, email: null, address: null };
}

/** Money for many tickets at once: what each charges, has been paid, and still owes. */
export async function ticketMoney(ids: number[]) {
  const out = new Map<number, ReturnType<typeof ticketTotals>>();
  if (!ids.length) return out;
  const [tickets, parts, pays] = await Promise.all([
    db.select({ id: repairTicket.id, labourCents: repairTicket.labourCents }).from(repairTicket).where(inArray(repairTicket.id, ids)),
    db.select({ ticketId: ticketPart.ticketId, costCents: ticketPart.costCents, priceCents: ticketPart.priceCents }).from(ticketPart).where(inArray(ticketPart.ticketId, ids)),
    db.select({ ticketId: ticketPayment.ticketId, kind: ticketPayment.kind, amountCents: ticketPayment.amountCents }).from(ticketPayment).where(inArray(ticketPayment.ticketId, ids)),
  ]);
  for (const t of tickets) {
    out.set(t.id, ticketTotals({ labourCents: t.labourCents, parts: parts.filter((p) => p.ticketId === t.id), payments: pays.filter((p) => p.ticketId === t.id) }));
  }
  return out;
}

export type CustomerResult = {
  customer: Customer;
  devices: Device[];
  open: { code: string; status: TicketStatus; deviceId: number }[];
  matched: string | null; // why a device or ticket search found this customer
};

/**
 * The Storefront search. Finds customers by name, phone digits, email or code, plus customers whose
 * device serial, IMEI or model matches, or who own the ticket typed. Anonymised customers never match.
 */
export async function findCustomers(raw: string, limit = 12): Promise<CustomerResult[]> {
  const q = raw.trim().slice(0, 80);
  if (!q) return [];
  const upper = q.toUpperCase();
  const digits = phoneDigits(q);
  const live = isNull(customer.anonymizedAt);

  const why = new Map<number, string | null>();
  if (TICKET_RE.test(upper)) {
    const t = await db.select({ customerId: repairTicket.customerId }).from(repairTicket).where(eq(repairTicket.code, upper)).get();
    if (t) why.set(t.customerId, `Ticket ${upper}`);
  }
  const direct = await db
    .select({ id: customer.id })
    .from(customer)
    .where(and(live, or(eq(customer.code, upper), contains(customer.name, q), contains(customer.email, q), digits && digits.length >= 3 ? contains(customer.phoneDigits, digits) : undefined)))
    .orderBy(desc(customer.updatedAt))
    .limit(limit);
  for (const r of direct) if (!why.has(r.id)) why.set(r.id, null);
  const devs = await db
    .select({ customerId: device.customerId, model: device.model, serial: device.serial, imei: device.imei })
    .from(device)
    .innerJoin(customer, eq(device.customerId, customer.id))
    .where(and(live, or(contains(device.serial, q), contains(device.imei, q), contains(device.model, q))))
    .limit(limit);
  for (const d of devs) if (!why.has(d.customerId)) why.set(d.customerId, d.serial?.toLowerCase().includes(q.toLowerCase()) ? `S/N ${d.serial}` : d.imei?.includes(q) ? `IMEI ${d.imei}` : d.model);

  const ids = [...why.keys()].slice(0, limit);
  if (!ids.length) return [];
  const [custs, devices, open] = await Promise.all([
    db.select().from(customer).where(inArray(customer.id, ids)),
    db.select().from(device).where(inArray(device.customerId, ids)).orderBy(desc(device.createdAt)),
    db
      .select({ customerId: repairTicket.customerId, code: repairTicket.code, status: repairTicket.status, deviceId: repairTicket.deviceId })
      .from(repairTicket)
      .where(and(inArray(repairTicket.customerId, ids), inArray(repairTicket.status, OPEN_STATUSES)))
      .orderBy(desc(repairTicket.createdAt)),
  ]);
  const byId = new Map(custs.map((c) => [c.id, c]));
  return ids
    .filter((id) => byId.has(id))
    .map((id) => ({
      customer: byId.get(id)!,
      devices: devices.filter((d) => d.customerId === id),
      open: open.filter((t) => t.customerId === id),
      matched: why.get(id) ?? null,
    }));
}

/** Everything on the Storefront board: open tickets with their device, customer and whether a part has arrived. */
export async function openTickets() {
  const rows = await db
    .select({ ticket: repairTicket, customerName: customer.name, customerCode: customer.code, device: device })
    .from(repairTicket)
    .innerJoin(customer, eq(repairTicket.customerId, customer.id))
    .innerJoin(device, eq(repairTicket.deviceId, device.id))
    .where(inArray(repairTicket.status, OPEN_STATUSES))
    .orderBy(asc(repairTicket.createdAt));
  const arrived = await partsArrived(rows.map((r) => r.ticket.id));
  return rows.map((r) => ({ ...r, partArrived: arrived.has(r.ticket.id) }));
}

/** Tickets that have a part reserved for them sitting in stock (bought on a purchase order for that ticket, now received). */
export async function partsArrived(ticketIds: number[]) {
  if (!ticketIds.length) return new Set<number>();
  const rows = await db
    .select({ ticketId: purchaseLine.ticketId })
    .from(item)
    .innerJoin(purchaseLine, eq(item.purchaseLineId, purchaseLine.id))
    .where(and(inArray(purchaseLine.ticketId, ticketIds), eq(item.status, "in_stock")));
  return new Set(rows.map((r) => r.ticketId!));
}

export async function getCustomer(code: string) {
  if (!CUSTOMER_RE.test(code)) return null;
  const c = await db.query.customer.findFirst({ where: eq(customer.code, code) });
  if (!c) return null;
  const [devices, tickets] = await Promise.all([
    db.select().from(device).where(eq(device.customerId, c.id)).orderBy(desc(device.createdAt)),
    db.select().from(repairTicket).where(eq(repairTicket.customerId, c.id)).orderBy(desc(repairTicket.createdAt)),
  ]);
  const totals = await ticketMoney(tickets.map((t) => t.id));
  return { customer: c, devices, tickets: tickets.map((t) => ({ ticket: t, money: totals.get(t.id)! })) };
}

export async function getTicket(code: string) {
  if (!TICKET_RE.test(code)) return null;
  const t = await db.query.repairTicket.findFirst({ where: eq(repairTicket.code, code) });
  if (!t) return null;
  const [c, d, parts, payments, events, photos, reserved, ordered] = await Promise.all([
    db.query.customer.findFirst({ where: eq(customer.id, t.customerId) }),
    db.query.device.findFirst({ where: eq(device.id, t.deviceId) }),
    db
      .select({ part: ticketPart, tag: item.tag, art: category.art, cover: item.coverPhotoId })
      .from(ticketPart)
      .leftJoin(item, eq(ticketPart.itemId, item.id))
      .leftJoin(category, eq(item.categoryId, category.id))
      .where(eq(ticketPart.ticketId, t.id))
      .orderBy(asc(ticketPart.createdAt)),
    db.select({ payment: ticketPayment, by: user.username }).from(ticketPayment).leftJoin(user, eq(ticketPayment.userId, user.id)).where(eq(ticketPayment.ticketId, t.id)).orderBy(asc(ticketPayment.at)),
    db.select({ event: ticketEvent, by: user.username }).from(ticketEvent).leftJoin(user, eq(ticketEvent.userId, user.id)).where(eq(ticketEvent.ticketId, t.id)).orderBy(desc(ticketEvent.at), desc(ticketEvent.id)),
    db.select({ id: photo.id }).from(photo).where(eq(photo.ticketId, t.id)).orderBy(asc(photo.createdAt)),
    // Parts bought for this ticket that have arrived and are waiting in stock.
    db
      .select({ id: item.id, tag: item.tag, name: item.name, costCents: item.costCents, art: category.art, cover: item.coverPhotoId })
      .from(item)
      .leftJoin(category, eq(item.categoryId, category.id))
      .innerJoin(purchaseLine, eq(item.purchaseLineId, purchaseLine.id))
      .where(and(eq(purchaseLine.ticketId, t.id), eq(item.status, "in_stock"))),
    // Purchase orders with a line for this ticket.
    db
      .selectDistinct({ number: purchaseOrder.number, status: purchaseOrder.status })
      .from(purchaseLine)
      .innerJoin(purchaseOrder, eq(purchaseLine.poId, purchaseOrder.id))
      .where(eq(purchaseLine.ticketId, t.id)),
  ]);
  if (!c || !d) return null;
  const money = ticketTotals({ labourCents: t.labourCents, parts: parts.map((p) => p.part), payments: payments.map((p) => p.payment) });
  return { ticket: t, customer: c, device: d, parts, payments, events, photos: photos.map((p) => p.id), reserved, ordered, money };
}

/** In-stock items to add to a job: repair parts first, then anything matching the filter. */
export async function partsInStock(q: string | undefined, limit = 30) {
  const where = [eq(item.status, "in_stock")];
  if (q) {
    const t = q.slice(0, 80);
    where.push(or(contains(item.name, t), contains(item.tag, t), contains(item.notes, t))!);
  }
  return db
    .select({ id: item.id, tag: item.tag, name: item.name, costCents: item.costCents, art: category.art, cover: item.coverPhotoId, repairPart: item.repairPart })
    .from(item)
    .leftJoin(category, eq(item.categoryId, category.id))
    .where(and(...where))
    .orderBy(desc(item.repairPart), desc(item.createdAt))
    .limit(limit);
}

/** Customer counts for the Storefront header. */
export async function storeCounts() {
  const row = await db
    .select({ open: sql<number>`count(*) filter (where ${inArray(repairTicket.status, OPEN_STATUSES)})`, ready: sql<number>`count(*) filter (where ${repairTicket.status} = 'ready')` })
    .from(repairTicket)
    .get();
  return { open: Number(row?.open ?? 0), ready: Number(row?.ready ?? 0) };
}

/* ───────── shop settings ───────── */

export const SHOP_KEYS = ["shop.name", "shop.address", "shop.phone", "shop.email", "shop.terms", "shop.warrantyDays"] as const;
export type ShopKey = (typeof SHOP_KEYS)[number];

export const SHOP_DEFAULTS: Record<ShopKey, string> = {
  "shop.name": "Repair shop",
  "shop.address": "",
  "shop.phone": "",
  "shop.email": "",
  "shop.terms": "Devices left more than 90 days after we tell you they're ready may be recycled. We're not responsible for data loss; back up what you can. Repairs are covered for the warranty period shown, for the same fault and the parts we fitted.",
  "shop.warrantyDays": "30",
};

export async function shopSettings(): Promise<Record<ShopKey, string>> {
  const rows = await db.select().from(setting).where(inArray(setting.key, [...SHOP_KEYS]));
  const out = { ...SHOP_DEFAULTS };
  for (const r of rows) out[r.key as ShopKey] = r.value;
  return out;
}
