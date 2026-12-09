import { test } from "node:test";
import assert from "node:assert/strict";
import { carrierTrackingUrl, detectCarrier, normalizeTracking } from "../src/lib/carriers/detect";
import { parseFedex, parseUps, parseUsps, TrackingError } from "../src/lib/carriers/parse";

test("detects the carrier from the number's format", () => {
  assert.equal(detectCarrier("1Z999AA10123456784"), "ups");
  assert.equal(detectCarrier("1z 999 aa1 01 2345 6784"), "ups");
  assert.equal(detectCarrier("9400 1000 0000 0000 0000 00"), "usps");
  assert.equal(detectCarrier("9205590164917312751089"), "usps");
  assert.equal(detectCarrier("EC123456789US"), "usps");
  assert.equal(detectCarrier("420902109400111899223197428490"), "usps"); // 420 + ZIP+4 prefix
  assert.equal(detectCarrier("123456789012"), "fedex");
  assert.equal(detectCarrier("9612345678901234567890"), "fedex"); // FedEx Ground 96…
  assert.equal(detectCarrier("ABC"), "other");
  assert.equal(detectCarrier("hello world tracking"), "other");
});

test("normalises spaces, dashes, case and USPS ZIP prefixes", () => {
  assert.equal(normalizeTracking(" 1z-999 aa1 "), "1Z999AA1");
  assert.equal(normalizeTracking("42090210 9400111899223197428490"), "9400111899223197428490");
});

test("links only to the carriers' own sites, with the number encoded", () => {
  assert.equal(carrierTrackingUrl("ups", "1Z999AA10123456784"), "https://www.ups.com/track?tracknum=1Z999AA10123456784");
  assert.match(carrierTrackingUrl("usps", "9400100000000000000000")!, /^https:\/\/tools\.usps\.com\//);
  assert.match(carrierTrackingUrl("fedex", "123456789012")!, /^https:\/\/www\.fedex\.com\//);
  assert.equal(carrierTrackingUrl("other", "123456789012"), null);
  assert.ok(!carrierTrackingUrl("ups", "1Z&x=<script>")!.includes("<"));
});

test("parses a USPS response", () => {
  const r = parseUsps({
    trackingNumber: "9400100000000000000000",
    statusCategory: "In Transit",
    status: "Arrived at USPS Regional Facility",
    expectedDeliveryTimeStamp: "2026-12-12T00:00:00Z",
    trackingEvents: [
      { eventType: "Accepted at USPS Origin Facility", eventTimestamp: "2026-12-08T09:00:00Z", eventCity: "RICHMOND", eventState: "VA" },
      { eventType: "Arrived at USPS Regional Facility", eventTimestamp: "2026-12-09T14:30:00Z", eventCity: "SEATTLE", eventState: "WA" },
    ],
  });
  assert.equal(r.status, "in_transit");
  assert.equal(r.statusText, "Arrived at USPS Regional Facility");
  assert.equal(r.eta?.toISOString(), "2026-12-12T00:00:00.000Z");
  assert.equal(r.events[0].text, "Arrived at USPS Regional Facility"); // newest first
  assert.equal(r.events[0].place, "SEATTLE, WA");
});

test("USPS delivered, alerts and 'not delivered' wording", () => {
  const delivered = parseUsps({ statusCategory: "Delivered", status: "Delivered, In/At Mailbox", trackingEvents: [{ eventType: "Delivered, In/At Mailbox", eventTimestamp: "2026-12-10T16:00:00Z" }] });
  assert.equal(delivered.status, "delivered");
  assert.equal(delivered.deliveredAt?.toISOString(), "2026-12-10T16:00:00.000Z");
  assert.equal(delivered.eta, null);
  assert.equal(parseUsps({ statusCategory: "Alert", status: "Delivery Attempted - No Access" }).status, "exception");
  assert.equal(parseUsps({ status: "Package not delivered yet" }).status, "in_transit");
  assert.equal(parseUsps({ statusCategory: "Pre-Shipment", status: "Shipping Label Created" }).status, "pre_transit");
  assert.throws(() => parseUsps({ error: { message: "Invalid tracking number" } }), TrackingError);
});

test("parses a UPS response", () => {
  const r = parseUps({
    trackResponse: {
      shipment: [
        {
          package: [
            {
              trackingNumber: "1Z999AA10123456784",
              currentStatus: { description: "Out For Delivery Today", code: "OT", type: "I" },
              deliveryDate: [{ type: "SDD", date: "20261211" }],
              activity: [
                { date: "20261211", time: "071500", status: { type: "I", description: "Out For Delivery Today" }, location: { address: { city: "Portland", stateProvince: "OR" } } },
                { date: "20261210", time: "220000", status: { type: "I", description: "Arrived at Facility" }, location: { address: { city: "Portland", stateProvince: "OR" } } },
              ],
            },
          ],
        },
      ],
    },
  });
  assert.equal(r.status, "out_for_delivery");
  assert.equal(r.eta?.toISOString(), "2026-12-11T00:00:00.000Z");
  assert.equal(r.events.length, 2);
  assert.equal(r.events[0].at, "2026-12-11T07:15:00.000Z");

  const delivered = parseUps({ trackResponse: { shipment: [{ package: [{ currentStatus: { description: "Delivered", type: "D" }, deliveryDate: [{ type: "DEL", date: "20261211" }], activity: [] }] }] } });
  assert.equal(delivered.status, "delivered");
  assert.equal(delivered.deliveredAt?.toISOString(), "2026-12-11T00:00:00.000Z");
  assert.throws(() => parseUps({ response: { errors: [{ code: "151044", message: "Tracking number not found" }] } }), /not found/);
});

test("parses a FedEx response", () => {
  const r = parseFedex({
    output: {
      completeTrackResults: [
        {
          trackingNumber: "123456789012",
          trackResults: [
            {
              latestStatusDetail: { code: "IT", derivedCode: "IT", statusByLocale: "In transit", description: "In transit" },
              dateAndTimes: [{ type: "ESTIMATED_DELIVERY", dateTime: "2026-12-13T20:00:00-05:00" }],
              scanEvents: [
                { date: "2026-12-09T08:00:00-06:00", eventDescription: "Departed FedEx location", scanLocation: { city: "MEMPHIS", stateOrProvinceCode: "TN" } },
                { date: "2026-12-08T18:00:00-06:00", eventDescription: "Picked up", scanLocation: { city: "DALLAS", stateOrProvinceCode: "TX" } },
              ],
            },
          ],
        },
      ],
    },
  });
  assert.equal(r.status, "in_transit");
  assert.equal(r.events[0].text, "Departed FedEx location");
  assert.equal(r.eta?.toISOString(), "2026-12-14T01:00:00.000Z");
  assert.equal(parseFedex({ output: { completeTrackResults: [{ trackResults: [{ latestStatusDetail: { code: "DL" } }] }] } }).status, "delivered");
  assert.equal(parseFedex({ output: { completeTrackResults: [{ trackResults: [{ latestStatusDetail: { derivedCode: "DE" } }] }] } }).status, "exception");
  assert.throws(() => parseFedex({ output: { completeTrackResults: [{ trackResults: [{ error: { code: "TRACKING.TRACKINGNUMBER.NOTFOUND", message: "Tracking number cannot be found." } }] }] } }), TrackingError);
});

test("odd or empty carrier JSON never crashes the parser", () => {
  for (const junk of [null, 42, "text", [], {}, { trackResponse: { shipment: "nope" } }, { output: { completeTrackResults: [{}] } }]) {
    assert.equal(parseUsps(junk).status, "unknown");
    assert.equal(parseFedex(junk).status, "unknown");
    assert.doesNotThrow(() => parseUps(junk));
  }
});
