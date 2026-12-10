import { NextResponse } from "next/server";
import { sqlite } from "@/db";
import { audit } from "@/lib/audit";
import { csvMoney, itemProfit, toCsv } from "@/lib/selling";
import { hasRole } from "@/lib/roles";
import { getCurrentUser } from "@/lib/session";
import { loadLedger } from "@/lib/budget";
import { filterRows, PERIODS, periodRange, type Period } from "@/lib/budget-rules";
import { BUCKET, INCOME_SOURCE } from "@/lib/labels";

/** The Budget ledger for the period and filter in the URL, the same rows the ledger page shows. */
async function ledgerCsv(url: URL) {
  const sp = url.searchParams;
  const p = (PERIODS as readonly string[]).includes(sp.get("p") ?? "") ? (sp.get("p") as Period) : "month";
  const { from, to } = periodRange(p, new Date(), { from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined });
  const kind = sp.get("kind") ?? undefined;
  const rows = filterRows(await loadLedger(from, to), kind || undefined, sp.get("q")?.slice(0, 80) || undefined);
  const label = { ...INCOME_SOURCE, ...BUCKET };
  return {
    header: ["Date", "In or out", "Kind", "What", "Detail", "Reference", "Amount"],
    rows: rows.map((r) => [r.at.toISOString().slice(0, 10), r.dir === "in" ? "In" : "Out", label[r.group] ?? r.group, r.title, r.sub, r.ref, csvMoney(r.dir === "in" ? r.amountCents : -r.amountCents)]),
    target: `ledger ${from.toISOString().slice(0, 10)}..${to.toISOString().slice(0, 10)}`,
  };
}

const KINDS = ["items", "purchases", "sales", "customers", "ledger"] as const;
/** Customer contact details are personal data, so only the Owner can export them. */
const OWNER_ONLY: Kind[] = ["customers"];
type Kind = (typeof KINDS)[number];

const iso = (ms: number | null) => (ms === null || ms === undefined ? "" : new Date(ms).toISOString().slice(0, 10));

type ItemRow = {
  tag: string;
  name: string;
  brand: string | null;
  model: string | null;
  partNumber: string | null;
  serial: string | null;
  category: string | null;
  status: string;
  testResult: string;
  grade: string | null;
  parentTag: string | null;
  location: string | null;
  poNumber: string | null;
  costCents: number;
  listingUrl: string | null;
  askingCents: number | null;
  soldCents: number | null;
  saleFeesCents: number | null;
  postageCents: number | null;
  soldOn: string | null;
  soldAt: number | null;
  createdAt: number;
};

const ITEMS_SQL = `
  SELECT i.tag, i.name, i.brand, i.model, i.part_number AS partNumber, i.serial, c.name AS category, i.status,
    i.test_result AS testResult, i.grade, p.tag AS parentTag, l.code AS location, po.number AS poNumber,
    i.cost_cents AS costCents, i.listing_url AS listingUrl, i.asking_cents AS askingCents, i.sold_cents AS soldCents,
    i.sale_fees_cents AS saleFeesCents, i.postage_cents AS postageCents, i.sold_on AS soldOn, i.sold_at AS soldAt,
    i.created_at AS createdAt
  FROM item i
  LEFT JOIN category c ON c.id = i.category_id
  LEFT JOIN item p ON p.id = i.parent_id
  LEFT JOIN location l ON l.id = i.location_id
  LEFT JOIN purchase_line pl ON pl.id = i.purchase_line_id
  LEFT JOIN purchase_order po ON po.id = pl.po_id`;

function build(kind: Kind): { header: string[]; rows: unknown[][] } {
  if (kind === "customers") {
    const rows = sqlite
      .prepare(
        `SELECT c.code, c.name, c.phone, c.email, c.address, c.contact_pref AS pref, c.created_at AS createdAt,
           (SELECT count(*) FROM device d WHERE d.customer_id = c.id) AS devices,
           (SELECT count(*) FROM repair_ticket t WHERE t.customer_id = c.id) AS tickets
         FROM customer c WHERE c.anonymized_at IS NULL ORDER BY c.id`,
      )
      .all() as { code: string; name: string; phone: string | null; email: string | null; address: string | null; pref: string; createdAt: number; devices: number; tickets: number }[];
    return {
      header: ["Code", "Name", "Phone", "Email", "Address", "Contact by", "Devices", "Repairs", "Added"],
      rows: rows.map((r) => [r.code, r.name, r.phone, r.email, r.address, r.pref, r.devices, r.tickets, iso(r.createdAt)]),
    };
  }
  if (kind === "purchases") {
    const rows = sqlite
      .prepare(
        `SELECT po.number, po.marketplace, po.seller, po.order_ref AS orderRef, po.status, po.ordered_at AS orderedAt,
           coalesce(sum(pl.qty * pl.unit_price_cents), 0) AS goods, po.shipping_cents AS shipping, po.fees_cents AS fees,
           po.tax_cents AS tax, coalesce(sum(pl.qty), 0) AS units, coalesce(sum(pl.received_qty), 0) AS received, po.url
         FROM purchase_order po LEFT JOIN purchase_line pl ON pl.po_id = po.id
         GROUP BY po.id ORDER BY po.ordered_at DESC`,
      )
      .all() as { number: string; marketplace: string; seller: string | null; orderRef: string | null; status: string; orderedAt: number; goods: number; shipping: number; fees: number; tax: number; units: number; received: number; url: string | null }[];
    return {
      header: ["Number", "Marketplace", "Seller", "Order ref", "Status", "Ordered", "Goods", "Shipping", "Fees", "Tax", "Total", "Units", "Received", "Listing link"],
      rows: rows.map((r) => [r.number, r.marketplace, r.seller, r.orderRef, r.status, iso(r.orderedAt), csvMoney(r.goods), csvMoney(r.shipping), csvMoney(r.fees), csvMoney(r.tax), csvMoney(r.goods + r.shipping + r.fees + r.tax), r.units, r.received, r.url]),
    };
  }
  const sales = kind === "sales";
  const rows = sqlite.prepare(`${ITEMS_SQL} ${sales ? "WHERE i.status = 'sold' ORDER BY i.sold_at DESC" : "ORDER BY i.id"}`).all() as ItemRow[];
  if (sales) {
    return {
      header: ["Tag", "Name", "Category", "Sold on", "Sold", "Sold for", "Fees", "Postage", "Cost", "Profit", "Pulled from", "Purchase"],
      rows: rows.map((r) => [r.tag, r.name, r.category, r.soldOn, iso(r.soldAt), csvMoney(r.soldCents), csvMoney(r.saleFeesCents), csvMoney(r.postageCents), csvMoney(r.costCents), csvMoney(itemProfit(r)), r.parentTag, r.poNumber]),
    };
  }
  return {
    header: ["Tag", "Name", "Brand", "Model", "Part number", "Serial", "Category", "Status", "Test result", "Grade", "Pulled from", "Location", "Purchase", "Cost", "Listing link", "Asking", "Sold for", "Fees", "Postage", "Profit", "Sold on", "Sold", "Added"],
    rows: rows.map((r) => [r.tag, r.name, r.brand, r.model, r.partNumber, r.serial, r.category, r.status, r.testResult, r.grade, r.parentTag, r.location, r.poNumber, csvMoney(r.costCents), r.listingUrl, csvMoney(r.askingCents), csvMoney(r.soldCents), csvMoney(r.saleFeesCents), csvMoney(r.postageCents), csvMoney(itemProfit(r)), r.soldOn, iso(r.soldAt), iso(r.createdAt)]),
  };
}

/** CSV downloads for Owners and Editors (customers: Owner only). Every export is written to the audit log, and toCsv defuses formulas. */
export async function GET(request: Request, ctx: RouteContext<"/api/export/[kind]">) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Not signed in", { status: 401 });
  if (!hasRole(user.role, "editor")) return new NextResponse("Not allowed", { status: 403 });
  const kind = (await ctx.params).kind as Kind;
  if (!KINDS.includes(kind)) return new NextResponse("Not found", { status: 404 });
  if (OWNER_ONLY.includes(kind) && user.role !== "owner") return new NextResponse("Not allowed", { status: 403 });

  const { header, rows, target } = kind === "ledger" ? await ledgerCsv(new URL(request.url)) : { ...build(kind), target: kind };
  await audit("export", { userId: user.id, actor: user.username, target, detail: { rows: rows.length } });
  const date = new Date().toISOString().slice(0, 10);
  // A byte-order mark so Excel reads the file as UTF-8.
  return new NextResponse(`﻿${toCsv(header, rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tims-${kind}-${date}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
