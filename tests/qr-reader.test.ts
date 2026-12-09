import { test } from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { parseScan } from "../src/lib/selling";

/**
 * Draws a label's QR code the way src/components/qr.tsx makes it (error correction M), into an
 * RGBA frame like a camera's: grey paper, the code off-centre, soft edges and sensor noise.
 */
function frame(text: string, opts: { size: number; modulePx: number; offset: [number, number]; blur: boolean; seed: number }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 4;
  const { size, modulePx } = opts;
  let s = opts.seed;
  // mulberry32: a small seeded generator, so every run draws the same frames.
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const lum = new Float32Array(size * size);
  const x0 = (size - (n + quiet * 2) * modulePx) / 2 + opts.offset[0];
  const y0 = (size - (n + quiet * 2) * modulePx) / 2 + opts.offset[1];
  const dark = (px: number, py: number) => {
    const c = Math.floor((px - x0) / modulePx) - quiet;
    const r = Math.floor((py - y0) / modulePx) - quiet;
    return c >= 0 && r >= 0 && c < n && r < n && qr.modules.get(r, c);
  };
  // 4 × 4 samples per pixel, as a lens and sensor average what falls on each pixel.
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let t = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) t += dark(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4) ? 40 : 205;
      lum[y * size + x] = t / 16;
    }
  let out = lum;
  if (opts.blur) {
    out = new Float32Array(lum.length);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let t = 0;
        let k = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < size && yy < size) {
              t += lum[yy * size + xx];
              k++;
            }
          }
        out[y * size + x] = t / k;
      }
  }
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    // ±5 levels: phones denoise video before the page sees it. (jsQR reads blocks that vary by
    // more than 24 levels as detail, so harsher noise on blank paper looks like speckle to it.)
    const v = Math.max(0, Math.min(255, out[i] + (rand() - 0.5) * 10));
    rgba.set([v, v, v, 255], i * 4);
  }
  return rgba;
}

const LABELS = ["https://tims.example.com/s/TIMS-00042", "https://tims.example.com/s/L-0007", "http://192.168.1.20:3000/s/TIMS-12345"];

test("the built-in reader decodes TIMS labels as a phone camera sees them", () => {
  let seed = 1;
  for (const text of LABELS)
    // Pixels per module in the decoded crop: 2.5 is a 25 mm label about 25 cm from a 1280 × 720
    // phone camera, 12 is one held close. Below 2.5 the code is too small to read reliably.
    for (const modulePx of [2.5, 4, 7, 12])
      for (const blur of [false, true]) {
        const size = 720;
        const img = frame(text, { size, modulePx, offset: [37, -23], blur, seed: seed++ });
        const got = jsQR(img, size, size, { inversionAttempts: "dontInvert" });
        assert.equal(got?.data, text, `${text} at ${modulePx}px per module${blur ? ", blurred" : ""}`);
        assert.notEqual(parseScan(got!.data), null);
      }
});

test("a frame with no code reads as nothing", () => {
  const size = 320;
  const img = new Uint8ClampedArray(size * size * 4).fill(200);
  assert.equal(jsQR(img, size, size, { inversionAttempts: "dontInvert" }), null);
});
