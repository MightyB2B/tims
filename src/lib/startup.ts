import "server-only";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db } from "@/db";
import { category, invite } from "@/db/schema";
import { createLink, userCount } from "@/lib/accounts";
import { env } from "@/lib/env";
import { startTrackingPoller } from "@/lib/tracking-poller";

const DEFAULT_CATEGORIES: { name: string; art: (typeof category.$inferInsert)["art"] }[] = [
  { name: "Consoles", art: "console" },
  { name: "Handhelds", art: "handheld" },
  { name: "Laptops", art: "laptop" },
  { name: "Motherboards", art: "board" },
  { name: "Drives", art: "drive" },
  { name: "Power supplies", art: "psu" },
  { name: "ICs", art: "chip" },
  { name: "Modules", art: "module" },
  { name: "Shells & cases", art: "shell" },
  { name: "Other", art: "box" },
];

/** Runs once when the server starts: migrate, seed, and offer the first-run setup link. */
export async function startup() {
  migrate(db, { migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });

  const anyCategory = await db.query.category.findFirst();
  if (!anyCategory) await db.insert(category).values(DEFAULT_CATEGORIES);

  if ((await userCount()) === 0) {
    // Replace any older, unused setup link so only the newest one works.
    await db.delete(invite).where(and(eq(invite.kind, "setup"), isNull(invite.usedAt)));
    const { url } = await createLink({ kind: "setup", role: "owner", hours: 24 });
    const line = "─".repeat(64);
    console.log(`\n${line}\n TIMS setup: no accounts yet. Create the Owner here (valid 24 h, one use):\n\n   ${url}\n\n If it expires, restart TIMS for a new link.\n${line}\n`);
  }
  startTrackingPoller();
  console.log(`[tims] ready · data in ${env.dataDir}`);
}
