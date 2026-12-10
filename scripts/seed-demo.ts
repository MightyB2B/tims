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
type DemoLine = { description: string; category: string; qty: number; unitPriceCents: number; kind?: (typeof s.LINE_KINDS)[number] };
function po(
  v: Omit<typeof s.purchaseOrder.$inferInsert, "number">,
  lines: DemoLine[],
  parcels: Omit<typeof s.shipment.$inferInsert, "poId">[] = [],
) {
  const number = `PO-${String(next("purchase")).padStart(4, "0")}`;
  const row = db.insert(s.purchaseOrder).values({ ...v, number }).returning().get();
  const shares = allocateExtras(lines, (v.shippingCents ?? 0) + (v.feesCents ?? 0) + (v.taxCents ?? 0));
  lines.forEach((l, i) =>
    db.insert(s.purchaseLine).values({ poId: row.id, description: l.description, kind: l.kind ?? "stock", categoryId: cat(l.category), qty: l.qty, unitPriceCents: l.unitPriceCents, allocatedCents: shares[i], sort: i }).run(),
  );
  for (const p of parcels) db.insert(s.shipment).values({ ...p, poId: row.id }).run();
  return row;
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

/* Testing: two checklists attached to categories, and two Models with part lists. */
const steps = (...qs: [string, string?][]) => JSON.stringify(qs.map(([q, hint]) => (hint ? { q, hint } : { q })));
const consoleCheck = db
  .insert(s.testTemplate)
  .values({
    name: "Console bench check",
    steps: steps(
      ["Powers on?", "Power light comes on and the fan spins."],
      ["Shows a picture?", "Composite or HDMI, whichever it has."],
      ["Controller ports work?", "Try each port with a known-good pad."],
      ["Reads a disc or cartridge?"],
      ["Any burning smell or loud noise?", "Fail if yes."],
      ["Ran for 10 minutes without freezing?"],
    ),
  })
  .returning()
  .get();
const handheldCheck = db
  .insert(s.testTemplate)
  .values({ name: "Handheld check", steps: steps(["Powers on?"], ["Screen clear, no dead lines?"], ["All buttons respond?"], ["Speaker and headphone jack work?"], ["Charges or holds batteries?"]) })
  .returning()
  .get();
db.update(s.category).set({ testTemplateId: consoleCheck.id }).where(eq(s.category.name, "Consoles")).run();
db.update(s.category).set({ testTemplateId: handheldCheck.id }).where(eq(s.category.name, "Handhelds")).run();

const parts = (...ps: [string, "part" | "ic", string | null, number][]) => JSON.stringify(ps.map(([name, kind, c, valueCents]) => ({ name, kind, categoryId: c ? cat(c) : null, valueCents })));
const wiiModel = db
  .insert(s.model)
  .values({
    brand: "Nintendo",
    name: "Wii",
    modelNumber: "RVL-001",
    categoryId: cat("Consoles"),
    parts: parts(["Motherboard", "part", "Motherboards", 1500], ["Disc drive", "part", "Drives", 1200], ["Bluetooth module", "part", "Modules", 300], ["Power supply", "part", "Power supplies", 600], ["Shell & fan", "part", "Shells & cases", 300], ["NAND flash", "ic", "ICs", 400]),
    notes: "Early boards have GameCube ports. Check for a swollen capacitor near the AV port.",
  })
  .returning()
  .get();
const gcModel = db
  .insert(s.model)
  .values({
    brand: "Nintendo",
    name: "GameCube",
    modelNumber: "DOL-001",
    categoryId: cat("Consoles"),
    parts: parts(["Motherboard", "part", "Motherboards", 2500], ["Disc drive", "part", "Drives", 1500], ["Controller board", "part", "Modules", 800], ["Digital AV port", "part", "Modules", 3000], ["Shell", "part", "Shells & cases", 600]),
  })
  .returning()
  .get();
db.update(s.item).set({ modelId: wiiModel.id }).where(eq(s.item.id, wii.id)).run();
db.update(s.item).set({ modelId: gcModel.id }).where(eq(s.item.name, "GameCube DOL-001")).run();

/* Tools: a received order with a tool, a repair part and supplies, and two tools on the bench. */
const toolOrder = po(
  { marketplace: "amazon", orderedAt: daysAgo(12), shippingCents: 0, feesCents: 0, taxCents: 812, status: "received" },
  [
    { description: "Pinecil soldering iron", category: "Other", kind: "tool", qty: 1, unitPriceCents: 2599 },
    { description: "iPhone 12 battery", category: "Other", kind: "part", qty: 1, unitPriceCents: 1899 },
    { description: "Solder wire and flux", category: "Other", kind: "supply", qty: 1, unitPriceCents: 1450 },
  ],
);
const toolCode = () => `TL-${String(next("tool")).padStart(4, "0")}`;
const pinecilLine = db.select().from(s.purchaseLine).where(eq(s.purchaseLine.poId, toolOrder.id)).all();
db.update(s.purchaseLine).set({ receivedQty: 1 }).where(eq(s.purchaseLine.poId, toolOrder.id)).run();
db.insert(s.tool).values({ code: toolCode(), name: "Pinecil soldering iron", brand: "Pine64", costCents: 2599 + pinecilLine[0].allocatedCents, acquiredAt: daysAgo(10), purchaseLineId: pinecilLine[0].id, locationId: office }).run();
db.insert(s.tool).values({ code: toolCode(), name: "Bench multimeter", brand: "Fluke", serial: "FL-87V-2231", costCents: 6500, acquiredAt: daysAgo(200), locationId: office, notes: "Added by hand: bought before TIMS." }).run();
const battery = add({ name: "iPhone 12 battery", categoryId: null, status: "in_stock", costCents: 1899 + pinecilLine[1].allocatedCents, locationId: bins[3], purchaseLineId: pinecilLine[1].id }, "Received on a purchase order");

/* Storefront: two customers, three devices and three tickets at different stages. */
const customerCode = () => `CU-${String(next("customer")).padStart(4, "0")}`;
const ticketCode = () => `RT-${String(next("ticket")).padStart(4, "0")}`;
function customerRow(name: string, phone: string, email: string | null, contactPref: (typeof s.CONTACT_PREFS)[number]) {
  return db.insert(s.customer).values({ code: customerCode(), name, phone, phoneDigits: phone.replace(/\D/g, ""), email, contactPref }).returning().get();
}
const sam = customerRow("Sam Rivera", "(555) 010-2244", "sam@example.com", "text");
const priya = customerRow("Priya Shah", "555-010-7781", null, "phone");
const samPhone = db.insert(s.device).values({ customerId: sam.id, kind: "phone", brand: "Apple", model: "iPhone 12", imei: "356789100000001", color: "Blue" }).returning().get();
const samSwitch = db.insert(s.device).values({ customerId: sam.id, kind: "console", brand: "Nintendo", model: "Switch", serial: "XAW10000000001" }).returning().get();
const priyaLaptop = db.insert(s.device).values({ customerId: priya.id, kind: "laptop", brand: "Dell", model: "XPS 13 9310", serial: "DL9310-55A" }).returning().get();

function ticket(v: Omit<typeof s.repairTicket.$inferInsert, "code">, timeline: [number, string, string][]) {
  const row = db.insert(s.repairTicket).values({ ...v, code: ticketCode() }).returning().get();
  for (const [d, type, message] of timeline) db.insert(s.ticketEvent).values({ ticketId: row.id, type, message, at: daysAgo(d) }).run();
  return row;
}
const batteryJob = ticket(
  { customerId: sam.id, deviceId: samPhone.id, status: "repairing", issue: "Battery drains by lunchtime and the phone shuts off at 20%.", condition: "Light scratches on the back glass.", accessories: "None", estimateCents: 8900, labourCents: 4500, promisedAt: daysAgo(-1), createdAt: daysAgo(3) },
  [[3, "created", "Checked in"], [2, "status", "Diagnosing"], [1, "status", "Repairing"]],
);
db.insert(s.ticketPart).values({ ticketId: batteryJob.id, itemId: battery.id, description: "iPhone 12 battery", costCents: battery.costCents, priceCents: 4400 }).run();
db.update(s.item).set({ status: "used" }).where(eq(s.item.id, battery.id)).run();
db.insert(s.event).values({ itemId: battery.id, type: "status", message: `Used in repair ${batteryJob.code}` }).run();
db.insert(s.ticketPayment).values({ ticketId: batteryJob.id, kind: "deposit", method: "card", amountCents: 3000, at: daysAgo(3) }).run();

const switchJob = ticket(
  { customerId: sam.id, deviceId: samSwitch.id, status: "collected", issue: "Left Joy-Con rail loose; console doesn't detect it.", accessories: "Dock, left Joy-Con", estimateCents: 3500, labourCents: 3500, resolution: "Replaced the rail and its screws.", readyAt: daysAgo(20), closedAt: daysAgo(18), warrantyDays: 90, createdAt: daysAgo(24) },
  [[24, "created", "Checked in"], [22, "status", "Repairing"], [20, "status", "Ready"], [18, "status", "Collected"]],
);
db.insert(s.ticketPayment).values({ ticketId: switchJob.id, kind: "payment", method: "cash", amountCents: 3500, at: daysAgo(18) }).run();

ticket(
  { customerId: priya.id, deviceId: priyaLaptop.id, status: "waiting_customer", issue: "Won't power on after a coffee spill.", condition: "Sticky keyboard, residue under the trackpad.", accessories: "Charger", customerUnlocks: true, estimateCents: 18000, createdAt: daysAgo(1) },
  [[1, "created", "Checked in"], [0.5, "status", "Waiting on the customer: quoted $180 for a board clean and a new keyboard"]],
);

/* Budget: a few expenses and two monthly limits. */
for (const [d, vendor, description, category, amountCents, method] of [
  [5, "Workshop landlord", "Bench space rent", "rent", 45000, "bank"],
  [8, "Adobe", "Photoshop subscription", "software", 2299, "card"],
  [14, "Uline", "Bubble mailers", "shipping", 3150, "card"],
  [40, "Workshop landlord", "Bench space rent", "rent", 45000, "bank"],
] as const)
  db.insert(s.expense).values({ spentAt: daysAgo(d), vendor, description, category, amountCents, method }).run();
for (const [bucket, monthlyCents] of [["rent", 45000], ["stock", 20000]] as const)
  db.insert(s.budgetTarget).values({ bucket, monthlyCents }).onConflictDoNothing().run();

console.log("Demo inventory, purchases, tools, checklists, models, repair tickets and expenses added.");
