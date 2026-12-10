/**
 * Rules for the customer's repair status page (/r/TOKEN): the link token, how long it works, and what
 * a customer may see. No database, so unit tested. The page shows far less than the ticket does:
 * no contact details, serials, IMEIs, costs, staff notes, sellers or tracking numbers.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { TicketStatus } from "./repairs";

/** HMAC-SHA256 in base64url: 43 characters. */
export const STATUS_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** A fresh nonce for a ticket's link. Replacing it resets the link. */
export const newStatusNonce = () => randomBytes(16).toString("base64url");

/**
 * The link token: an HMAC of the ticket's nonce with the server secret. The server can rebuild it for a
 * reprinted receipt, but a copy of the database alone (nonce and hash) can't produce a working link.
 */
export const deriveStatusToken = (secret: string, nonce: string) => createHmac("sha256", secret).update(`tims-repair-status:${nonce}`).digest("base64url");

/** What's stored and looked up: the token's SHA-256 hash. */
export const hashStatusToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A closed repair's link keeps working for this long after it closes, then stops. */
export const LINK_DAYS_AFTER_CLOSE = 30;

const CLOSED: TicketStatus[] = ["collected", "unrepairable", "cancelled"];

export function linkWorks(t: { status: TicketStatus; closedAt: Date | null; updatedAt: Date }, now: Date) {
  if (!CLOSED.includes(t.status)) return true;
  const closed = t.closedAt ?? t.updatedAt;
  return now.getTime() - closed.getTime() <= LINK_DAYS_AFTER_CLOSE * 86400_000;
}

/** The steps along the top. Waiting steps show only while the repair is in one. */
const JOURNEY: TicketStatus[] = ["checked_in", "diagnosing", "waiting_customer", "waiting_parts", "repairing", "ready", "collected"];
export function publicJourney(status: TicketStatus) {
  const steps = JOURNEY.filter((s) => (s !== "waiting_customer" && s !== "waiting_parts") || s === status);
  return { steps, at: steps.indexOf(status) };
}

/** One plain sentence for each status, written to the customer. */
export const STATUS_NOTE: Record<TicketStatus, string> = {
  checked_in: "We have your device and it's in the queue.",
  diagnosing: "We're working out what's wrong.",
  waiting_customer: "We need to hear from you before we carry on. Please give us a call.",
  waiting_parts: "We're waiting for a part to arrive.",
  repairing: "Your device is being repaired.",
  ready: "Your device is ready to pick up.",
  collected: "Collected. Thanks for coming in.",
  unrepairable: "We weren't able to repair this device. Please come and collect it.",
  cancelled: "This repair was cancelled.",
};

export type PartStage = "ordered" | "shipped" | "delivered" | "arrived";
export const PART_STAGE: Record<PartStage, string> = {
  ordered: "Ordered",
  shipped: "On its way",
  delivered: "Delivered to the shop",
  arrived: "Arrived",
};

/**
 * How far a part bought for the repair has got. Uses only the order and its parcels' stages and
 * expected dates; carriers, tracking numbers, sellers and prices are never shown.
 */
export function partStage(
  line: { qty: number; receivedQty: number },
  poStatus: string,
  parcels: { status: string; eta: Date | null }[],
): { stage: PartStage; eta: Date | null } {
  if (line.receivedQty >= line.qty) return { stage: "arrived", eta: null };
  if (poStatus === "ready" || parcels.some((p) => p.status === "delivered")) return { stage: "delivered", eta: null };
  const moving = parcels.filter((p) => p.status === "in_transit" || p.status === "out_for_delivery");
  if (moving.length) {
    const etas = moving.map((p) => p.eta).filter((d): d is Date => d instanceof Date);
    return { stage: "shipped", eta: etas.length ? new Date(Math.max(...etas.map((d) => d.getTime()))) : null };
  }
  return { stage: "ordered", eta: null };
}

/** Only a first name, so a shared or photographed slip gives away as little as possible. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
