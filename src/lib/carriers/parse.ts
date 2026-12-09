/**
 * Pure parsers that turn each carrier's tracking JSON into one shape. They never throw on odd input:
 * carrier responses change, so every field is read defensively and unknowns fall back to "unknown".
 */

export type ShipmentStatus = "unknown" | "pre_transit" | "in_transit" | "out_for_delivery" | "delivered" | "exception";

export type TrackEvent = { at: string | null; text: string; place: string | null };

export type TrackResult = {
  status: ShipmentStatus;
  statusText: string | null;
  eta: Date | null;
  deliveredAt: Date | null;
  events: TrackEvent[]; // newest first, at most 30
};

export class TrackingError extends Error {}

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const date = (v: unknown): Date | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};
const place = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ") || null;

function finish(status: ShipmentStatus, statusText: string | null, eta: Date | null, events: TrackEvent[], deliveredAt?: Date | null): TrackResult {
  const sorted = events
    .filter((e) => e.text)
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
    .slice(0, 30);
  if (status === "unknown" && sorted.length) status = "in_transit";
  const delivered = status === "delivered" ? (deliveredAt ?? (sorted[0]?.at ? new Date(sorted[0].at) : null)) : null;
  return { status, statusText, eta: status === "delivered" ? null : eta, deliveredAt: delivered, events: sorted };
}

/* ───────── USPS (Tracking 3.0, OAuth) ───────── */

export function uspsStatus(category: string | null, text: string | null): ShipmentStatus {
  const s = `${category ?? ""} ${text ?? ""}`.toLowerCase();
  if (!s.trim()) return "unknown";
  if (s.includes("delivered") && !s.includes("not delivered") && !s.includes("undeliverable")) return "delivered";
  if (s.includes("out for delivery") || s.includes("available for pickup")) return "out_for_delivery";
  if (/alert|exception|attempt|return to sender|undeliverable|refused|held|delay/.test(s)) return "exception";
  if (/pre-shipment|pre-transit|label created|shipping label|awaiting item/.test(s)) return "pre_transit";
  return "in_transit";
}

export function parseUsps(body: unknown): TrackResult {
  const b = obj(body);
  const err = obj(b.error);
  if (str(err.message)) throw new TrackingError(`USPS: ${str(err.message)}`);
  const category = str(b.statusCategory);
  const text = str(b.status) ?? str(b.statusSummary);
  const events = arr(b.trackingEvents).map((e) => {
    const x = obj(e);
    return { at: date(x.eventTimestamp)?.toISOString() ?? null, text: str(x.eventType) ?? "", place: place(str(x.eventCity), str(x.eventState)) };
  });
  const eta = date(b.expectedDeliveryTimeStamp) ?? date(b.expectedDeliveryDate) ?? date(obj(b.expectedDelivery).date);
  return finish(uspsStatus(category, text), text, eta, events);
}

/* ───────── UPS (Track API v1) ───────── */

function upsDate(d: unknown, t?: unknown): Date | null {
  const ds = str(d);
  if (!ds || !/^\d{8}$/.test(ds)) return null;
  const ts = str(t) && /^\d{6}$/.test(str(t)!) ? str(t)! : "000000";
  // UPS gives local time with no zone; treat it as UTC so ordering is stable.
  const iso = `${ds.slice(0, 4)}-${ds.slice(4, 6)}-${ds.slice(6, 8)}T${ts.slice(0, 2)}:${ts.slice(2, 4)}:${ts.slice(4, 6)}Z`;
  const out = new Date(iso);
  return Number.isNaN(out.getTime()) ? null : out;
}

export function upsStatus(type: string | null, description: string | null): ShipmentStatus {
  const d = (description ?? "").toLowerCase();
  if (type === "D") return "delivered";
  if (d.includes("out for delivery")) return "out_for_delivery";
  if (type === "X" || type === "RS") return "exception";
  if (type === "M" || type === "MV" || d.includes("label created") || d.includes("shipper created a label")) return "pre_transit";
  if (type === "I" || type === "P") return "in_transit";
  return "unknown";
}

export function parseUps(body: unknown): TrackResult {
  const b = obj(body);
  const errors = arr(obj(b.response).errors);
  if (errors.length) throw new TrackingError(`UPS: ${str(obj(errors[0]).message) ?? "tracking failed"}`);
  const pkg = obj(arr(obj(arr(obj(b.trackResponse).shipment)[0]).package)[0]);
  const warn = arr(obj(arr(obj(b.trackResponse).shipment)[0]).warnings);
  if (!Object.keys(pkg).length && warn.length) throw new TrackingError(`UPS: ${str(obj(warn[0]).message) ?? "no tracking information"}`);

  const activity = arr(pkg.activity).map((a) => {
    const x = obj(a);
    const st = obj(x.status);
    const addr = obj(obj(x.location).address);
    return {
      at: upsDate(x.date, x.time)?.toISOString() ?? null,
      text: str(st.description) ?? "",
      place: place(str(addr.city), str(addr.stateProvince)),
      type: str(st.type),
    };
  });
  const current = obj(pkg.currentStatus);
  const latestType = activity[0]?.type ?? null;
  const text = str(current.description) ?? activity[0]?.text ?? null;
  const status = upsStatus(str(current.type) ?? latestType, text);
  const dates = arr(pkg.deliveryDate).map(obj);
  const eta = upsDate(dates.find((d) => d.type === "SDD" || d.type === "RDD")?.date);
  const delivered = upsDate(dates.find((d) => d.type === "DEL")?.date);
  return finish(status, text, eta, activity.map(({ at, text, place }) => ({ at, text, place })), delivered);
}

/* ───────── FedEx (Track API v1) ───────── */

export function fedexStatus(code: string | null): ShipmentStatus {
  switch (code) {
    case "DL":
      return "delivered";
    case "OD":
      return "out_for_delivery";
    case "OC":
    case "IN":
      return "pre_transit";
    case "DE":
    case "SE":
    case "CA":
    case "DY":
    case "RS":
    case "HL":
      return "exception";
    case null:
    case "":
      return "unknown";
    default:
      return "in_transit";
  }
}

export function parseFedex(body: unknown): TrackResult {
  const b = obj(body);
  const errors = arr(b.errors);
  if (errors.length) throw new TrackingError(`FedEx: ${str(obj(errors[0]).message) ?? "tracking failed"}`);
  const result = obj(arr(obj(arr(obj(b.output).completeTrackResults)[0]).trackResults)[0]);
  const err = obj(result.error);
  if (str(err.message) || str(err.code)) throw new TrackingError(`FedEx: ${str(err.message) ?? str(err.code)}`);

  const latest = obj(result.latestStatusDetail);
  const code = str(latest.derivedCode) ?? str(latest.code);
  const text = str(latest.statusByLocale) ?? str(latest.description);
  const events = arr(result.scanEvents).map((e) => {
    const x = obj(e);
    const loc = obj(x.scanLocation);
    return { at: date(x.date)?.toISOString() ?? null, text: str(x.eventDescription) ?? "", place: place(str(loc.city), str(loc.stateOrProvinceCode)) };
  });
  const times = arr(result.dateAndTimes).map(obj);
  const eta = date(times.find((t) => t.type === "ESTIMATED_DELIVERY")?.dateTime) ?? date(obj(obj(result.estimatedDeliveryTimeWindow).window).ends);
  const delivered = date(times.find((t) => t.type === "ACTUAL_DELIVERY")?.dateTime);
  return finish(fedexStatus(code), text, eta, events, delivered);
}
