import { test } from "node:test";
import assert from "node:assert/strict";
import { isNetworkFailure, isSafari, uploadFailedMessage } from "../src/lib/upload-failure";

const UA = {
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15",
  safariIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.2 Mobile/15E148 Safari/604.1",
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
  android: "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
};

test("Safari is told to use Chrome; Chrome, Edge, Firefox and Android are not", () => {
  assert.equal(isSafari(UA.safariMac), true);
  assert.equal(isSafari(UA.safariIphone), true);
  for (const ua of [UA.chromeMac, UA.chromeIphone, UA.edge, UA.firefox, UA.android]) assert.equal(isSafari(ua), false, ua);
  assert.match(uploadFailedMessage(UA.safariMac), /Google Chrome/);
  assert.doesNotMatch(uploadFailedMessage(UA.chromeMac), /Chrome/);
});

test("only network failures count, not errors the server sent", () => {
  assert.equal(isNetworkFailure(new TypeError("Load failed")), true);
  assert.equal(isNetworkFailure(new Error("Something went wrong")), false);
});
