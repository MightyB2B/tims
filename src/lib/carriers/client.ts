import "server-only";
import { type Carrier, normalizeTracking, TRACKING_RE } from "./detect";
import { parseFedex, parseUps, parseUsps, TrackingError, type TrackResult } from "./parse";

/**
 * Calls the carriers' own free developer APIs. Every host is a fixed constant (no user-supplied URLs,
 * so no SSRF), every request has a timeout, and responses are size-capped before parsing.
 * Keys come only from the environment (.env) and never reach the browser or the logs.
 */

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2_000_000;

const KEYS = {
  usps: { id: process.env.USPS_CLIENT_ID, secret: process.env.USPS_CLIENT_SECRET },
  ups: { id: process.env.UPS_CLIENT_ID, secret: process.env.UPS_CLIENT_SECRET },
  fedex: { id: process.env.FEDEX_API_KEY, secret: process.env.FEDEX_SECRET_KEY },
};

export function carrierConfigured(c: Carrier): c is "usps" | "ups" | "fedex" {
  return c !== "other" && Boolean(KEYS[c].id && KEYS[c].secret);
}

async function readJson(res: Response, who: string): Promise<unknown> {
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) throw new TrackingError(`${who}: response too large`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new TrackingError(`${who}: response too large`);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new TrackingError(`${who}: unreadable response (HTTP ${res.status})`);
  }
}

async function call(who: string, url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new TrackingError(`${who}: ${timeout ? "timed out" : "couldn't connect"}`);
  }
  return { status: res.status, body: await readJson(res, who) };
}

/* ───────── OAuth tokens, cached until shortly before they expire ───────── */

const globalTokens = globalThis as unknown as { timsCarrierTokens?: Map<string, { token: string; until: number }> };
const tokens = (globalTokens.timsCarrierTokens ??= new Map());

async function token(c: "usps" | "ups" | "fedex"): Promise<string> {
  const hit = tokens.get(c);
  if (hit && hit.until > Date.now()) return hit.token;
  const { id, secret } = KEYS[c];
  let r: { status: number; body: unknown };
  if (c === "usps") {
    r = await call("USPS", "https://apis.usps.com/oauth2/v3/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
    });
  } else if (c === "ups") {
    r = await call("UPS", "https://onlinetools.ups.com/security/v1/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "client_credentials" }),
    });
  } else {
    r = await call("FedEx", "https://apis.fedex.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id!, client_secret: secret! }),
    });
  }
  const b = r.body as { access_token?: unknown; expires_in?: unknown };
  if (r.status !== 200 || typeof b.access_token !== "string") {
    throw new TrackingError(`${c.toUpperCase()}: sign-in to the carrier API failed (HTTP ${r.status}). Check the keys in .env.`);
  }
  const seconds = Number(b.expires_in) || 3000;
  tokens.set(c, { token: b.access_token, until: Date.now() + Math.max(60, seconds - 120) * 1000 });
  return b.access_token;
}

/* ───────── tracking ───────── */

export async function trackWithCarrier(carrier: Carrier, raw: string): Promise<TrackResult> {
  if (!carrierConfigured(carrier)) throw new TrackingError("No API keys for this carrier.");
  const n = normalizeTracking(raw);
  if (!TRACKING_RE.test(n)) throw new TrackingError("That tracking number doesn't look right.");
  const auth = { Authorization: `Bearer ${await token(carrier)}`, Accept: "application/json" };

  if (carrier === "usps") {
    // Tracking 3.0 (OAuth). USPS supports it until 31 July 2027; v3r2 is its replacement.
    const r = await call("USPS", `https://apis.usps.com/tracking/v3/tracking/${encodeURIComponent(n)}?expand=DETAIL`, { headers: auth });
    if (r.status === 401) tokens.delete("usps");
    if (r.status !== 200) throw new TrackingError(`USPS: ${errorText(r.body) ?? `HTTP ${r.status}`}`);
    return parseUsps(r.body);
  }
  if (carrier === "ups") {
    const r = await call("UPS", `https://onlinetools.ups.com/api/track/v1/details/${encodeURIComponent(n)}?locale=en_US`, {
      headers: { ...auth, transId: crypto.randomUUID().replace(/-/g, "").slice(0, 32), transactionSrc: "tims" },
    });
    if (r.status === 401) tokens.delete("ups");
    if (r.status !== 200 && r.status !== 404) throw new TrackingError(`UPS: ${errorText(r.body) ?? `HTTP ${r.status}`}`);
    return parseUps(r.body);
  }
  const r = await call("FedEx", "https://apis.fedex.com/track/v1/trackingnumbers", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json", "X-locale": "en_US" },
    body: JSON.stringify({ includeDetailedScans: true, trackingInfo: [{ trackingNumberInfo: { trackingNumber: n } }] }),
  });
  if (r.status === 401) tokens.delete("fedex");
  if (r.status !== 200) throw new TrackingError(`FedEx: ${errorText(r.body) ?? `HTTP ${r.status}`}`);
  return parseFedex(r.body);
}

function errorText(body: unknown): string | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const first = (v: unknown) => (Array.isArray(v) ? (v[0] as Record<string, unknown> | undefined) : undefined);
  const msg =
    (b.error as Record<string, unknown> | undefined)?.message ??
    first(b.errors)?.message ??
    first((b.response as Record<string, unknown> | undefined)?.errors)?.message;
  return typeof msg === "string" ? msg.slice(0, 200) : null;
}
