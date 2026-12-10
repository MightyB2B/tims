import type { Tone } from "@/components/ui";

export const STATUS: Record<string, { label: string; tone: Tone }> = {
  ordered: { label: "Ordered", tone: "tr" },
  in_transit: { label: "In transit", tone: "tr" },
  received: { label: "Received", tone: "neu" },
  testing: { label: "Testing", tone: "tst" },
  in_stock: { label: "In stock", tone: "ok" },
  for_parts: { label: "For parts", tone: "bad" },
  parted_out: { label: "Parted out", tone: "neu" },
  listed: { label: "Listed", tone: "tr" },
  sold: { label: "Sold", tone: "neu" },
  scrapped: { label: "Scrapped", tone: "neu" },
  used: { label: "Used in repair", tone: "neu" },
};

/** Repair ticket status: grey at the ends, amber while you're working on it, blue while it waits on someone else. */
export const TICKET_STATUS: Record<string, { label: string; tone: Tone }> = {
  checked_in: { label: "Checked in", tone: "neu" },
  diagnosing: { label: "Diagnosing", tone: "tst" },
  waiting_customer: { label: "Waiting on customer", tone: "tr" },
  waiting_parts: { label: "Waiting on parts", tone: "tr" },
  repairing: { label: "Repairing", tone: "tst" },
  ready: { label: "Ready for pickup", tone: "ok" },
  collected: { label: "Collected", tone: "neu" },
  unrepairable: { label: "Can't repair", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neu" },
};

export const DEVICE_KIND: Record<string, { label: string; art: string }> = {
  phone: { label: "Phone", art: "phone" },
  tablet: { label: "Tablet", art: "tablet" },
  laptop: { label: "Laptop", art: "laptop" },
  console: { label: "Console", art: "console" },
  handheld: { label: "Handheld", art: "handheld" },
  other: { label: "Other", art: "box" },
};

export const CONTACT_PREF: Record<string, string> = { phone: "Call", text: "Text", email: "Email" };
export const PAYMENT_KIND: Record<string, string> = { deposit: "Deposit", payment: "Payment", refund: "Refund" };
export const PAYMENT_METHOD: Record<string, string> = { cash: "Cash", card: "Card", other: "Other" };

export const TEST: Record<string, { label: string; tone: Tone }> = {
  untested: { label: "Untested", tone: "neu" },
  working: { label: "Working", tone: "ok" },
  partial: { label: "Partial", tone: "tst" },
  dead: { label: "Dead", tone: "bad" },
};

export const LOCATION_KIND_LABEL: Record<string, string> = {
  room: "Room",
  shelving: "Shelving unit",
  shelf: "Shelf",
  drawer: "Drawer",
  other: "Area",
  box: "Box",
  bin: "Bin",
  tote: "Tote",
  bag: "Bag",
};

export { money, parseMoney } from "./money";

export function shortDate(d: Date | number | string) {
  return new Date(d).toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

export function dateTime(d: Date | number | string) {
  return new Date(d).toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Distinct, mid-tone colours for cost-split bars. */
export const PART_COLORS = ["#16a34a", "#0ea5e9", "#f59e0b", "#8b5cf6", "#ef4444", "#94a3b8", "#14b8a6", "#e879f9"];

export const MARKETPLACE: Record<string, string> = {
  ebay: "eBay",
  vinted: "Vinted",
  facebook: "Facebook Marketplace",
  whatnot: "Whatnot",
  mercari: "Mercari",
  amazon: "Amazon",
  aliexpress: "AliExpress",
  supplier: "Parts supplier",
  local: "Local pickup",
  other: "Other",
};

/** What a purchase line is for, and what receiving it makes. */
export const LINE_KIND: Record<string, { label: string; becomes: string }> = {
  stock: { label: "Stock", becomes: "Items to resell" },
  part: { label: "Repair part", becomes: "Repair-part items" },
  tool: { label: "Tool", becomes: "Tools" },
  supply: { label: "Supply", becomes: "Nothing to track" },
};

/** Purchase order status. Blue while the goods are on their way, amber when they're waiting for you. */
export const PO_STATUS: Record<string, { label: string; tone: Tone }> = {
  ordered: { label: "Ordered", tone: "tr" },
  in_transit: { label: "In transit", tone: "tr" },
  ready: { label: "Ready to receive", tone: "tst" },
  partial: { label: "Partly received", tone: "tst" },
  received: { label: "Received", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neu" },
};

export const SHIP_STATUS: Record<string, { label: string; tone: Tone }> = {
  unknown: { label: "Not checked", tone: "neu" },
  pre_transit: { label: "Label created", tone: "tr" },
  in_transit: { label: "In transit", tone: "tr" },
  out_for_delivery: { label: "Out for delivery", tone: "tr" },
  delivered: { label: "Delivered", tone: "ok" },
  exception: { label: "Problem", tone: "bad" },
};

/** Budget spending buckets: purchase line kinds and expense categories together. */
export const BUCKET: Record<string, string> = {
  stock: "Stock to resell",
  part: "Repair parts",
  tool: "Tools and equipment",
  supply: "Supplies",
  rent: "Rent and utilities",
  software: "Software and subscriptions",
  shipping: "Shipping supplies",
  fees: "Marketplace and payment fees",
  other: "Other",
};
export const EXPENSE_CATEGORY: Record<string, string> = {
  rent: "Rent and utilities",
  software: "Software and subscriptions",
  shipping: "Shipping supplies",
  fees: "Marketplace and payment fees",
  tool: "Tools",
  other: "Other",
};
export const EXPENSE_METHOD: Record<string, string> = { card: "Card", cash: "Cash", bank: "Bank transfer", other: "Other" };
export const INCOME_SOURCE: Record<string, string> = { resale: "Resale", repair: "Repairs" };
