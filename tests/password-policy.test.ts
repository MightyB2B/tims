import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPasswordPolicy } from "../src/lib/password-policy";

const rejected = [
  "short",
  "fourteen-chars",
  "password12345678",
  "qwerty1234567890",
  "123456789012345",
  "aaaaaaaaaaaaaaaa",
  "letmein123456789",
  "2024202420242024",
  "abcdefghijklmnop",
  "12345678password",
  "correcthorsebatterystaple",
  "my-name-is-deveditor-ok",
];
const accepted = ["toaster violin garden river", "copper-kettle-on-the-moon", "bench-7f3a91c2d4e8b6-sample"];

for (const pw of rejected) {
  test(`rejects ${JSON.stringify(pw)}`, () => {
    assert.notEqual(checkPasswordPolicy(pw, { username: "deveditor" }), null);
  });
}
for (const pw of accepted) {
  test(`accepts ${JSON.stringify(pw)}`, () => {
    assert.equal(checkPasswordPolicy(pw, { username: "deveditor" }), null);
  });
}
test("8 characters is enough once two-step sign-in is on", () => {
  assert.equal(checkPasswordPolicy("Tr4ilmix", { hasSecondFactor: true }), null);
  assert.notEqual(checkPasswordPolicy("Tr4ilmix"), null);
});
test("caps length at 128", () => {
  assert.notEqual(checkPasswordPolicy("x-y".repeat(50)), null);
});
