"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { customer, item, location, repairTicket, tool } from "@/db/schema";
import { getItemByTag, locationLabel, logEvent } from "@/lib/inventory";
import { STATUS } from "@/lib/labels";
import { parseScan } from "@/lib/selling";
import { ticketCodeForToken } from "@/lib/status-link";
import { assertUser } from "@/lib/session";

export type ScanResult =
  | { kind: "location"; code: string; name: string; path: string }
  | { kind: "item"; tag: string; href: string; name: string; status: string; path: string; moved: boolean; already: boolean; coverPhotoId: string | null }
  | { kind: "open"; href: string; code: string }
  | { kind: "error"; message: string };

const Input = z.object({ raw: z.string().max(300), into: z.string().max(20).nullable() });

/**
 * One scan. A location code becomes the target; an item tag or tool code is moved into the current
 * target, or just looked up if there isn't one. Only codes are read from a scan, never links.
 */
export async function scanAction(raw: string, into: string | null): Promise<ScanResult> {
  const user = await assertUser("editor");
  const p = Input.safeParse({ raw, into });
  if (!p.success) return { kind: "error", message: "That scan was too long to be a TIMS label." };
  const s = parseScan(p.data.raw);
  if (!s) return { kind: "error", message: "That isn't a TIMS label." };
  // A receipt's status link opens its ticket for staff.
  if (s.kind === "status") {
    const code = await ticketCodeForToken(s.token);
    return code ? { kind: "open", href: `/store/tickets/${code}`, code } : { kind: "error", message: "That receipt's link has been reset or isn't from this shop." };
  }
  // A repair receipt or device tag opens its ticket; nothing is moved.
  if (s.kind === "ticket") {
    const t = await db.query.repairTicket.findFirst({ where: eq(repairTicket.code, s.code), columns: { code: true } });
    return t ? { kind: "open", href: `/store/tickets/${t.code}`, code: t.code } : { kind: "error", message: `No repair has the code ${s.code}.` };
  }
  if (s.kind === "customer") {
    const c = await db.query.customer.findFirst({ where: eq(customer.code, s.code), columns: { code: true } });
    return c ? { kind: "open", href: `/store/customers/${c.code}`, code: c.code } : { kind: "error", message: `No customer has the code ${s.code}.` };
  }
  const all = await db.select().from(location);

  if (s.kind === "location") {
    const loc = all.find((l) => l.code === s.code);
    if (!loc) return { kind: "error", message: `No location has the code ${s.code}.` };
    return { kind: "location", code: loc.code, name: loc.name, path: locationLabel(all, loc.id) };
  }

  const target = p.data.into ? all.find((l) => l.code === p.data.into!.toUpperCase()) : null;

  if (s.kind === "tool") {
    const t = await db.query.tool.findFirst({ where: eq(tool.code, s.code) });
    if (!t) return { kind: "error", message: `No tool has the code ${s.code}.` };
    const base = { kind: "item" as const, tag: t.code, href: `/tools/${t.code}`, name: t.name, status: "tool", coverPhotoId: t.coverPhotoId };
    if (!target) return { ...base, path: locationLabel(all, t.locationId), moved: false, already: false };
    const path = locationLabel(all, target.id);
    if (t.locationId === target.id) return { ...base, path, moved: false, already: true };
    await db.update(tool).set({ locationId: target.id, updatedAt: new Date() }).where(eq(tool.id, t.id));
    revalidatePath(`/tools/${t.code}`);
    return { ...base, path, moved: true, already: false };
  }

  const row = await getItemByTag(s.tag);
  if (!row) return { kind: "error", message: `No item has the tag ${s.tag}.` };
  const it = row.item;
  const base = { kind: "item" as const, tag: it.tag, href: `/items/${it.tag}`, name: it.name, status: it.status, coverPhotoId: it.coverPhotoId };

  if (!target) return { ...base, path: locationLabel(all, it.locationId), moved: false, already: false };
  if (["sold", "scrapped", "parted_out", "used"].includes(it.status)) return { kind: "error", message: `${it.tag} is ${STATUS[it.status]?.label.toLowerCase()}, so it wasn't moved.` };
  const path = locationLabel(all, target.id);
  if (it.locationId === target.id) return { ...base, path, moved: false, already: true };

  await db.update(item).set({ locationId: target.id, updatedAt: new Date() }).where(eq(item.id, it.id));
  await logEvent(it.id, "moved", `Moved to ${path} (scanned)${it.locationId ? ` from ${locationLabel(all, it.locationId)}` : ""}`, user.id);
  revalidatePath(`/items/${it.tag}`);
  return { ...base, path, moved: true, already: false };
}
