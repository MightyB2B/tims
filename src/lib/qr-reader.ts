// Reads QR codes from a live <video>, in the browser. Uses the browser's own reader where it has one
// (Chrome on Android), and the bundled jsQR decoder everywhere else (Safari on iPhone, Firefox,
// desktop Chrome on Windows). jsQR is plain JavaScript loaded on demand: no WebAssembly, no CDN.

type NativeDetector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type NativeDetectorClass = { new (opts: { formats: string[] }): NativeDetector; getSupportedFormats?: () => Promise<string[]> };

export type CameraSupport = "ok" | "insecure" | "none";

/** Whether this page can use the camera at all. Browsers only allow it on https:// (or localhost). */
export function cameraSupport(): CameraSupport {
  if (typeof window === "undefined") return "none";
  if (!window.isSecureContext) return "insecure";
  return typeof navigator.mediaDevices?.getUserMedia === "function" ? "ok" : "none";
}

export type QrReader = { engine: "native" | "built-in"; read: (video: HTMLVideoElement) => Promise<string | null> };

/** The share of the frame's short side that is decoded: the area inside the on-screen guide, plus a margin. */
const CROP = 0.8;
/** Largest side handed to jsQR: reads a 25 mm label from about 10 to 25 cm (see tests/qr-reader.test.ts), and stays fast on a phone. */
const MAX_SIDE = 720;

async function nativeReader(): Promise<QrReader | null> {
  const B = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (!B) return null;
  try {
    const formats = (await B.getSupportedFormats?.()) ?? [];
    if (!formats.includes("qr_code")) return null;
    const det = new B({ formats: ["qr_code"] });
    return {
      engine: "native",
      read: async (video) => (await det.detect(video))[0]?.rawValue || null,
    };
  } catch {
    return null;
  }
}

async function builtInReader(): Promise<QrReader> {
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No 2D canvas");
  return {
    engine: "built-in",
    read: async (video) => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return null;
      // A centred square, scaled down if it's large.
      const side = Math.floor(Math.min(vw, vh) * CROP);
      const out = Math.min(side, MAX_SIDE);
      if (canvas.width !== out) canvas.width = canvas.height = out;
      ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, out, out);
      const img = ctx.getImageData(0, 0, out, out);
      // Labels are printed dark on light, so skip the inverted pass and halve the work.
      return jsQR(img.data, out, out, { inversionAttempts: "dontInvert" })?.data || null;
    },
  };
}

export async function createQrReader(): Promise<QrReader> {
  return (await nativeReader()) ?? (await builtInReader());
}
