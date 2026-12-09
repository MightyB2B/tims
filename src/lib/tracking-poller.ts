import "server-only";
import { carrierConfigured } from "@/lib/carriers/client";
import type { Carrier } from "@/lib/carriers/detect";
import { checkShipment, dueShipments } from "@/lib/purchasing";

/**
 * Checks open parcels with the carriers every few hours, inside the TIMS server process.
 * One parcel at a time, with a short pause between calls, so the free API quotas are never strained.
 * Set TIMS_TRACKING_HOURS (1–24, default 4) to change how often.
 */

const hours = Math.min(24, Math.max(1, Number(process.env.TIMS_TRACKING_HOURS) || 4));
const EVERY_MS = hours * 60 * 60 * 1000;
const FIRST_RUN_MS = 60 * 1000;
const PAUSE_MS = 1500;

const g = globalThis as unknown as { timsTrackingTimer?: NodeJS.Timeout; timsTrackingRunning?: boolean };

export function anyCarrierConfigured() {
  return (["usps", "ups", "fedex"] as Carrier[]).some(carrierConfigured);
}

export async function pollOnce() {
  if (g.timsTrackingRunning) return { checked: 0 };
  g.timsTrackingRunning = true;
  let checked = 0;
  try {
    const due = (await dueShipments(EVERY_MS)).filter((s) => carrierConfigured(s.carrier as Carrier));
    for (const s of due) {
      await checkShipment(s.id, { force: true });
      checked++;
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    if (checked) console.log(`[tracking] checked ${checked} parcel${checked === 1 ? "" : "s"}`);
  } catch (err) {
    console.error("[tracking] run failed", err instanceof Error ? err.message : err);
  } finally {
    g.timsTrackingRunning = false;
  }
  return { checked };
}

export function startTrackingPoller() {
  if (g.timsTrackingTimer) return; // once per process, also across dev hot reloads
  if (!anyCarrierConfigured()) {
    console.log("[tracking] no carrier API keys in .env, so parcels link to the carriers' own pages");
    return;
  }
  setTimeout(() => void pollOnce(), FIRST_RUN_MS).unref();
  g.timsTrackingTimer = setInterval(() => void pollOnce(), EVERY_MS);
  g.timsTrackingTimer.unref();
  console.log(`[tracking] checking open parcels every ${hours} h`);
}
