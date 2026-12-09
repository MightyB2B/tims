/**
 * Fills a development database with sample inventory so the visual pages have something to show.
 * Usage: npm run seed:demo   (refuses to run in production)
 */
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq, sql } from "drizzle-orm";
import * as s from "../src/db/schema";
import { allocateExtras } from "../src/lib/landed-cost";

if (process.env.NODE_ENV === "production") {
  console.error("seed-demo is for development only.");
  process.exit(1);
}

const dataDir = path.resolve(process.env.TIMS_DATA_DIR ?? "./data");
const sqlite = new Database(path.join(dataDir, "tims.db"));
sqlite.pragma("foreign_keys = ON");
const db = drizzle(sqlite, { schema: s });
const prefix = (process.env.TIMS_TAG_PREFIX ?? "TIMS").toUpperCase();

function next(name: string) {
  return db
    .insert(s.counter)
    .values({ name, value: 1 })
    .onConflictDoUpdate({ target: s.counter.name, set: { value: sql`${s.counter.value} + 1` } })
    .returning()
    .get().value;
}
const tag = () => `${prefix}-${String(next("item")).padStart(5, "0")}`;
const code = () => `L-${String(next("location")).padStart(4, "0")}`;
const cat = (name: string) => db.select().from(s.category).where(eq(s.category.name, name)).get()?.id ?? null;

function loc(name: string, kind: (typeof s.LOCATION_KINDS)[number], parentId: number | null, columns = 4, sort = 0) {
  const existing = db.select().from(s.location).where(eq(s.location.name, name)).get();
  if (existing && existing.parentId === parentId) return existing.id;
  return db.insert(s.location).values({ name, kind, parentId, columns, sort, code: code() }).returning().get().id;
}

type NewItem = Omit<typeof s.item.$inferInsert, "tag">;
function add(v: NewItem, note: string) {
  const row = db.insert(s.item).values({ ...v, tag: tag() }).returning().get();
  db.insert(s.event).values({ itemId: row.id, type: "created", message: note }).run();
  return row;
}

const garage = db.select().from(s.location).where(eq(s.location.name, "Garage")).get()?.id ?? loc("Garage", "room", null, 2);
const shelfB = loc("Shelf B", "shelf", garage, 4);
const office = loc("Office desk", "shelf", garage, 4, 1);
const bins = ["Bin 1", "Bin 2", "Bin 3", "Bin 4", "Bin 5", "Bin 6", "Bin 7", "Bin 8"].map((n, i) => loc(n, "bin", shelfB, 4, i));

const wii = add({ name: "Nintendo Wii", brand: "Nintendo", model: "RVL-001", categoryId: cat("Consoles"), status: "parted_out", testResult: "dead", costCents: 1840, locationId: bins[2], notes: "No video out on composite. Drive reads discs fine." }, "Added to inventory");
const mb = add({ name: "Motherboard", model: "RVL-CPU-40", categoryId: cat("Motherboards"), parentId: wii.id, status: "in_stock", costCents: 610, locationId: bins[4] }, `Pulled from Nintendo Wii (${wii.tag})`);
add({ name: "NAND flash IC", partNumber: "K9F4G08U0B", categoryId: cat("ICs"), parentId: mb.id, status: "in_stock", costCents: 200, locationId: bins[5] }, `Pulled from Motherboard (${mb.tag})`);
add({ name: "Disc drive", model: "DMS", categoryId: cat("Drives"), parentId: wii.id, status: "in_stock", testResult: "working", costCents: 520, locationId: bins[6] }, `Pulled from Nintendo Wii (${wii.tag})`);
add({ name: "Bluetooth module", partNumber: "BCM2045", categoryId: cat("Modules"), parentId: wii.id, status: "in_stock", costCents: 140, locationId: bins[4] }, `Pulled from Nintendo Wii (${wii.tag})`);
add({ name: "Power supply", categoryId: cat("Power supplies"), parentId: wii.id, status: "in_stock", costCents: 240, locationId: bins[2] }, `Pulled from Nintendo Wii (${wii.tag})`);
add({ name: "Shell & fan", categoryId: cat("Shells & cases"), parentId: wii.id, status: "in_stock", costCents: 130, locationId: bins[2] }, `Pulled from Nintendo Wii (${wii.tag})`);
add({ name: "GameCube DOL-001", brand: "Nintendo", categoryId: cat("Consoles"), status: "testing", costCents: 4200, locationId: bins[0] }, "Added to inventory");
add({ name: "PS2 slim, untested", brand: "Sony", model: "SCPH-90001", categoryId: cat("Consoles"), status: "received", costCents: 2200, locationId: bins[0] }, "Added to inventory");
add({ name: "Nintendo DS Lite", categoryId: cat("Handhelds"), status: "received", costCents: 1500, locationId: bins[1] }, "Added to inventory");
add({ name: "Game Boy Pocket", categoryId: cat("Handhelds"), status: "in_stock", testResult: "working", grade: "B", costCents: 2800, locationId: bins[1] }, "Added to inventory");
add({ name: "Game Boy Color", categoryId: cat("Handhelds"), status: "in_stock", testResult: "partial", costCents: 1050, quantity: 3, locationId: bins[1] }, "Added to inventory");
add({ name: "ThinkPad T60", brand: "Lenovo", categoryId: cat("Laptops"), status: "in_stock", testResult: "working", costCents: 4800, locationId: office }, "Added to inventory");
add({ name: "Xbox 360, red ring", brand: "Microsoft", categoryId: cat("Consoles"), status: "for_parts", testResult: "dead", costCents: 1500, locationId: bins[7] }, "Added to inventory");

/* Purchases: one on order, one on its way, one delivered and waiting to be received. */
type DemoLine = { description: string; category: string; qty: number; unitPriceCents: number };
function po(
  v: Omit<typeof s.purchaseOrder.$inferInsert, "number">,
  lines: DemoLine[],
  parcels: Omit<typeof s.shipment.$inferInsert, "poId">[] = [],
) {
  const number = `PO-${String(next("purchase")).padStart(4, "0")}`;
  const row = db.insert(s.purchaseOrder).values({ ...v, number }).returning().get();
  const shares = allocateExtras(lines, (v.shippingCents ?? 0) + (v.feesCents ?? 0) + (v.taxCents ?? 0));
  lines.forEach((l, i) =>
    db.insert(s.purchaseLine).values({ poId: row.id, description: l.description, categoryId: cat(l.category), qty: l.qty, unitPriceCents: l.unitPriceCents, allocatedCents: shares[i], sort: i }).run(),
  );
  for (const p of parcels) db.insert(s.shipment).values({ ...p, poId: row.id }).run();
}
const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000);
const events = (list: [number, string, string][]) => JSON.stringify(list.map(([h, text, place]) => ({ at: new Date(Date.now() - h * 3600_000).toISOString(), text, place })));

po(
  { marketplace: "ebay", seller: "retro_finds_88", orderRef: "23-11904-55821", url: "https://www.ebay.com/itm/000000000000", orderedAt: daysAgo(1), shippingCents: 1295, feesCents: 0, taxCents: 486, status: "ordered" },
  [{ description: "Sega Dreamcast, no power", category: "Consoles", qty: 1, unitPriceCents: 3500 }],
);
po(
  { marketplace: "vinted", seller: "marie.k", orderedAt: daysAgo(4), shippingCents: 599, feesCents: 245, taxCents: 0, status: "in_transit" },
  [
    { description: "Game Boy Advance SP", category: "Handhelds", qty: 1, unitPriceCents: 2600 },
    { description: "GBA cartridges, loose", category: "Other", qty: 4, unitPriceCents: 350 },
  ],
  [{ carrier: "usps", trackingNumber: "9400100000000000000000", status: "in_transit", manual: true, statusText: "Arrived at USPS Regional Facility", eta: new Date(Date.now() + 2 * 86400_000), events: events([[6, "Arrived at USPS Regional Facility", "SEATTLE, WA"], [30, "Accepted at USPS Origin Facility", "PORTLAND, OR"]]) }],
);
po(
  { marketplace: "facebook", seller: "Dan (Fremont)", orderedAt: daysAgo(6), shippingCents: 1800, feesCents: 0, taxCents: 0, status: "ready", notes: "Seller says the Xbox powers on but has no video." },
  [
    { description: "Xbox One S, no video", category: "Consoles", qty: 1, unitPriceCents: 4000 },
    { description: "Xbox One controllers", category: "Other", qty: 2, unitPriceCents: 900 },
  ],
  [{ carrier: "ups", trackingNumber: "1Z999AA10123456784", status: "delivered", manual: true, deliveredAt: daysAgo(0.2), statusText: "Delivered", events: events([[5, "Delivered", "FREMONT, CA"], [9, "Out For Delivery Today", "FREMONT, CA"]]) }],
);

console.log("Demo inventory and purchases added.");
