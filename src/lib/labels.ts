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

export const LOCATION_KIND_LABEL: Record<string, string> = { room: "Room", shelf: "Shelf", bin: "Bin", box: "Box", other: "Place" };

export { money, parseMoney } from "./money";

export function shortDate(d: Date | number | string) {
  return new Date(d).toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

export function dateTime(d: Date | number | string) {
  return new Date(d).toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Distinct, mid-tone colours for cost-split bars. */
export const PART_COLORS = ["#16a34a", "#0ea5e9", "#f59e0b", "#8b5cf6", "#ef4444", "#94a3b8", "#14b8a6", "#e879f9"];
