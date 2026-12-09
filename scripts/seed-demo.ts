/**
 * Fills a development database with sample inventory so the visual pages have something to show.
 * Usage: npm run seed:demo   (refuses to run in production)
 */
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq, sql } from "drizzle-orm";
import * as s from "../src/db/schema";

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

console.log("Demo inventory added.");
