/** Pure helpers: normalise a tracking number, guess its carrier, and link to the carrier's own page. */

export type Carrier = "usps" | "ups" | "fedex" | "other";

export const CARRIER_LABEL: Record<Carrier, string> = { usps: "USPS", ups: "UPS", fedex: "FedEx", other: "Other" };

/** Uppercase, without spaces or dashes. USPS "420 + ZIP" barcode prefixes are dropped. */
export function normalizeTracking(raw: string): string {
  const s = raw.toUpperCase().replace(/[\s-]/g, "");
  const zipPrefixed = /^420\d{5}(?:\d{4})?(9\d{21,25})$/.exec(s);
  return zipPrefixed ? zipPrefixed[1] : s;
}

/** Tracking numbers are letters and digits only, 8 to 40 characters. Anything else is refused. */
export const TRACKING_RE = /^[A-Z0-9]{8,40}$/;

export function detectCarrier(raw: string): Carrier {
  const n = normalizeTracking(raw);
  if (!TRACKING_RE.test(n)) return "other";
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return "ups";
  if (/^[A-Z]{2}\d{9}US$/.test(n)) return "usps"; // international, e.g. EC123456789US
  if (/^9[1-5]\d{18,24}$/.test(n)) return "usps"; // IMpb: 20 to 26 digits starting 91–95
  if (/^96\d{20}$/.test(n) || /^\d{12}$/.test(n) || /^\d{15}$/.test(n) || /^\d{20}$/.test(n) || /^\d{34}$/.test(n)) return "fedex";
  return "other";
}

/** The carrier's public tracking page. Built from a validated number, so nothing else can be injected. */
export function carrierTrackingUrl(carrier: Carrier, raw: string): string | null {
  const n = encodeURIComponent(normalizeTracking(raw));
  switch (carrier) {
    case "usps":
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
    case "ups":
      return `https://www.ups.com/track?tracknum=${n}`;
    case "fedex":
      return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
    default:
      return null;
  }
}
