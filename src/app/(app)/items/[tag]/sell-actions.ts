"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { item, MARKETPLACES } from "@/db/schema";
import { getItemByTag, logEvent } from "@/lib/inventory";
import { MARKETPLACE, money, parseMoney, STATUS } from "@/lib/labels";
import { isSafeHttpUrl } from "@/lib/links";
import { itemProfit } from "@/lib/selling";
import { assertUser } from "@/lib/session";

export type SellState = { error?: string; ok?: string; fields?: Record<string, string> } | undefined;

const NOT_SELLABLE = ["parted_out", "scrapped", "ordered", "in_transit", "used"];

function fieldsOf(form: FormData) {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$")) out[k] = v.slice(0, 1000);
  return out;
}

const Listing = z.object({
  listingUrl: z
    .string()
    .max(1000, "That listing link is too long.")
    .transform((s) => s.trim())
    .refine((s) => !s || isSafeHttpUrl(s), "The listing link should start with https://")
    .transform((s) => s || null),
  asking: z.string().max(20),
  markListed: z.boolean(),
});

export async function saveListingAction(tag: string, _prev: SellState, form: FormData): Promise<SellState> {
  const user = await assertUser("editor");
  const fields = fieldsOf(form);
  const row = await getItemByTag(tag);
  if (!row) return { error: "That item no longer exists.", fields };
  const it = row.item;
  if (it.status === "sold") return { error: "This item is already sold. Undo the sale first.", fields };
  const p = Listing.safeParse({ listingUrl: fields.listingUrl ?? "", asking: fields.asking ?? "", markListed: fields.markListed === "on" });
  if (!p.success) return { error: p.error.issues[0].message, fields };
  const askingCents = p.data.asking.trim() ? parseMoney(p.data.asking) : null;
  if (askingCents === null && p.data.asking.trim()) return { error: "The asking price should look like 25.00.", fields };
  const toListed = p.data.markListed && it.status !== "listed" && !NOT_SELLABLE.includes(it.status);

  await db
    .update(item)
    .set({ listingUrl: p.data.listingUrl, askingCents, ...(toListed ? { status: "listed" as const } : {}), updatedAt: new Date() })
    .where(eq(item.id, it.id));
  const bits = [askingCents !== null && askingCents !== it.askingCents ? `asking ${money(askingCents)}` : null, p.data.listingUrl && p.data.listingUrl !== it.listingUrl ? "listing link saved" : null].filter(Boolean);
  if (toListed) await logEvent(it.id, "status", `Listed${bits.length ? ` (${bits.join(", ")})` : ""} · Status: ${STATUS[it.status]?.label} → Listed`, user.id);
  else if (bits.length) await logEvent(it.id, "listing", `Listing updated: ${bits.join(", ")}`, user.id);
  revalidatePath(`/items/${tag}`);
  return { ok: toListed ? "Listed." : "Listing saved." };
}

const Sale = z.object({
  sold: z.string().trim().min(1, "Enter what it sold for."),
  fees: z.string().max(20),
  postage: z.string().max(20),
  soldOn: z.enum(MARKETPLACES),
  soldAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the sale date."),
});

export async function markSoldAction(tag: string, _prev: SellState, form: FormData): Promise<SellState> {
  const user = await assertUser("editor");
  const fields = fieldsOf(form);
  const row = await getItemByTag(tag);
  if (!row) return { error: "That item no longer exists.", fields };
  const it = row.item;
  if (it.status === "sold") return { error: "This item is already sold.", fields };
  if (NOT_SELLABLE.includes(it.status)) return { error: `A ${STATUS[it.status]?.label.toLowerCase()} item can't be sold.`, fields };
  const p = Sale.safeParse({ sold: fields.sold ?? "", fees: fields.fees ?? "", postage: fields.postage ?? "", soldOn: fields.soldOn, soldAt: fields.soldAt ?? "" });
  if (!p.success) return { error: p.error.issues[0].message, fields };
  const soldCents = parseMoney(p.data.sold);
  const feesCents = p.data.fees.trim() ? parseMoney(p.data.fees) : 0;
  const postageCents = p.data.postage.trim() ? parseMoney(p.data.postage) : 0;
  if (soldCents === null || feesCents === null || postageCents === null) return { error: "Amounts should look like 25.00.", fields };
  const soldAt = new Date(`${p.data.soldAt}T12:00:00`);
  if (Number.isNaN(soldAt.getTime()) || soldAt.getTime() > Date.now() + 36 * 3600_000) return { error: "The sale date can't be in the future.", fields };

  await db
    .update(item)
    .set({ status: "sold", soldCents, saleFeesCents: feesCents, postageCents, soldOn: p.data.soldOn, soldAt, updatedAt: new Date() })
    .where(eq(item.id, it.id));
  const profit = itemProfit({ status: "sold", costCents: it.costCents, soldCents, saleFeesCents: feesCents, postageCents });
  await logEvent(it.id, "sold", `Sold for ${money(soldCents)} on ${MARKETPLACE[p.data.soldOn]} · ${profit !== null && profit < 0 ? "loss" : "profit"} ${money(Math.abs(profit ?? 0))}`, user.id, { soldCents, feesCents, postageCents });
  revalidatePath(`/items/${tag}`);
  revalidatePath("/");
  return { ok: "Marked sold." };
}

export async function undoSaleAction(tag: string) {
  const user = await assertUser("editor");
  const row = await getItemByTag(tag);
  if (!row || row.item.status !== "sold") return;
  const back = row.item.listingUrl || row.item.askingCents !== null ? "listed" : "in_stock";
  await db
    .update(item)
    .set({ status: back, soldCents: null, saleFeesCents: null, postageCents: null, soldOn: null, soldAt: null, updatedAt: new Date() })
    .where(eq(item.id, row.item.id));
  await logEvent(row.item.id, "sale_undone", `Sale undone · Status: Sold → ${STATUS[back]?.label}`, user.id);
  revalidatePath(`/items/${tag}`);
  revalidatePath("/");
}
