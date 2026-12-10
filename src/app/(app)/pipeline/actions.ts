"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { item } from "@/db/schema";
import { getItemByTag, logEvent, TAG_RE } from "@/lib/inventory";
import { STATUS } from "@/lib/labels";
import { MOVE_TARGETS } from "@/lib/pipeline";
import { assertUser } from "@/lib/session";

const Lane = z.enum(MOVE_TARGETS);

export type MoveResult = { ok: true } | { ok: false; error: string };

export async function moveItemAction(tag: string, to: string): Promise<MoveResult> {
  const user = await assertUser("editor");
  const lane = Lane.safeParse(to);
  if (!lane.success || !TAG_RE.test(tag)) return { ok: false, error: "That move isn't allowed." };
  const row = await getItemByTag(tag);
  if (!row) return { ok: false, error: "That item no longer exists." };
  const from = row.item.status;
  if (!(MOVE_TARGETS as readonly string[]).includes(from)) return { ok: false, error: `${tag} is ${STATUS[from]?.label ?? from} now, so it can't be moved here.` };
  if (from === lane.data) return { ok: true };

  await db.update(item).set({ status: lane.data, updatedAt: new Date() }).where(eq(item.id, row.item.id));
  await logEvent(row.item.id, "status", `Status: ${STATUS[from]?.label} → ${STATUS[lane.data]?.label} (pipeline board)`, user.id);
  revalidatePath("/pipeline");
  revalidatePath(`/items/${tag}`);
  return { ok: true };
}
