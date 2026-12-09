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
};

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
  local: "Local pickup",
  other: "Other",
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
