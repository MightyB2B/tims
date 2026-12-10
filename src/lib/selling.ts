// Pure rules for profit, scanning and CSV. No database here, so it's easy to test.

/* ───────────── Profit ───────────── */

export type ProfitNode = {
  id: number;
  parentId: number | null;
  status: string;
  costCents: number;
  soldCents: number | null;
  saleFeesCents: number | null;
  postageCents: number | null;
};

/** What a sale brought in after fees and postage. Null if it isn't sold. */
export function netSale(n: Pick<ProfitNode, "status" | "soldCents" | "saleFeesCents" | "postageCents">): number | null {
  if (n.status !== "sold" || n.soldCents === null) return null;
  return n.soldCents - (n.saleFeesCents ?? 0) - (n.postageCents ?? 0);
}

/** Profit on one sold item: net sale less its cost basis. Null if it isn't sold. */
export function itemProfit(n: Pick<ProfitNode, "status" | "costCents" | "soldCents" | "saleFeesCents" | "postageCents">): number | null {
  const net = netSale(n);
  return net === null ? null : net - n.costCents;
}

export type Rollup = {
  sold: number; // items sold
  revenueCents: number; // sale prices
  netCents: number; // after fees and postage
  profitCents: number; // realised: sales less their cost, less written-off cost
  writtenOffCents: number; // scrapped items, and cost a part-out left unallocated
  inStockCents: number; // cost still sitting in unsold items
  items: number;
};

/**
 * Adds up a family of items (a system and everything pulled from it, or everything from one
 * purchase). A part-out moves the parent's cost into its parts, so each cent of cost is
 * counted once:
 * - sold items count their net sale less their cost;
 * - scrapped items write their cost off;
 * - a parted-out item writes off only the cost its parts didn't take;
 * - an item used in a repair has left stock; its cost is the repair ticket's now;
 * - anything else still holds its cost in stock.
 */
export function rollup(nodes: ProfitNode[]): Rollup {
  const childCost = new Map<number, number>();
  for (const n of nodes) if (n.parentId !== null) childCost.set(n.parentId, (childCost.get(n.parentId) ?? 0) + n.costCents);
  const r: Rollup = { sold: 0, revenueCents: 0, netCents: 0, profitCents: 0, writtenOffCents: 0, inStockCents: 0, items: nodes.length };
  for (const n of nodes) {
    const net = netSale(n);
    if (net !== null) {
      r.sold += 1;
      r.revenueCents += n.soldCents ?? 0;
      r.netCents += net;
      r.profitCents += net - n.costCents;
    } else if (n.status === "scrapped") {
      r.writtenOffCents += n.costCents;
      r.profitCents -= n.costCents;
    } else if (n.status === "used") {
      // Counted on the repair ticket that used it.
    } else if (n.status === "parted_out") {
      const left = Math.max(0, n.costCents - (childCost.get(n.id) ?? 0));
      r.writtenOffCents += left;
      r.profitCents -= left;
    } else {
      r.inStockCents += n.costCents;
    }
  }
  return r;
}

/** Everything below (and including) the given roots, from a flat list. */
export function descendants<T extends { id: number; parentId: number | null }>(all: T[], rootIds: number[]): T[] {
  const kids = new Map<number, T[]>();
  for (const n of all) if (n.parentId !== null) kids.set(n.parentId, [...(kids.get(n.parentId) ?? []), n]);
  const byId = new Map(all.map((n) => [n.id, n]));
  const out: T[] = [];
  const seen = new Set<number>();
  const stack = rootIds.filter((id) => byId.has(id));
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue; // guards against a bad loop in the data
    seen.add(id);
    out.push(byId.get(id)!);
    for (const k of kids.get(id) ?? []) stack.push(k.id);
  }
  return out;
}

/* ───────────── Scanning ───────────── */

export type Scanned = { kind: "item"; tag: string } | { kind: "location"; code: string } | { kind: "tool"; code: string } | { kind: "ticket"; code: string } | { kind: "customer"; code: string } | { kind: "status"; token: string } | null;

const LOC = /^L-\d{1,9}$/;
const TOOL = /^TL-\d{1,9}$/;
const TICKET = /^RT-\d{1,9}$/;
const CUSTOMER = /^CU-\d{1,9}$/;
const TAG = /^[A-Z0-9]{1,12}-\d{1,9}$/;

/**
 * Reads what a QR label (https://host/s/CODE), a barcode scanner or a person typed.
 * Only the code is used: the host in a scanned link is ignored, so a QR code can't send
 * the app anywhere else.
 */
export function parseScan(raw: string): Scanned {
  let s = raw.trim();
  if (!s || s.length > 300) return null;
  // A receipt's QR code holds the customer's status link; the server looks up its ticket.
  const r = s.match(/\/r\/([A-Za-z0-9_-]{43})\/?(?:[?#].*)?$/);
  if (r) return { kind: "status", token: r[1] };
  const m = s.match(/\/(?:s|items|locations|tools|tickets|customers)\/([A-Za-z0-9-]{1,30})\/?(?:[?#].*)?$/);
  if (m) s = m[1];
  s = s.toUpperCase();
  if (LOC.test(s)) return { kind: "location", code: s };
  // These come before item tags, whose pattern is broad.
  if (TOOL.test(s)) return { kind: "tool", code: s };
  if (TICKET.test(s)) return { kind: "ticket", code: s };
  if (CUSTOMER.test(s)) return { kind: "customer", code: s };
  if (TAG.test(s)) return { kind: "item", tag: s };
  return null;
}

/* ───────────── CSV ───────────── */

/**
 * One CSV cell. Quotes when needed, and defuses spreadsheet formulas (a cell starting with
 * = + - @ or a control character) by prefixing an apostrophe, so an item named "=HYPERLINK(…)"
 * can't run when the file is opened.
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Cents as a plain number for spreadsheets: 1234 → "12.34". */
export const csvMoney = (c: number | null | undefined) => (c === null || c === undefined ? "" : (c / 100).toFixed(2));
