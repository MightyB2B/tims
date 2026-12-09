"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, MapPin, X } from "lucide-react";
import { Alert, Button, Input } from "@/components/ui";
import { scanAction, type ScanResult } from "./actions";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: { new (opts: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
  }
}

type Logged = Extract<ScanResult, { kind: "item" }> & { at: number };

/**
 * Scan a shelf's label, then the items going onto it. Uses the camera where the browser can read
 * QR codes (Chrome and Edge on Android, and desktop Chrome); everywhere else, type a code or use a
 * USB or Bluetooth scanner, which types into the box.
 */
export function Scanner({ initialTarget }: { initialTarget: { code: string; path: string } | null }) {
  const [target, setTarget] = useState(initialTarget);
  const [log, setLog] = useState<Logged[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [camSupported, setCamSupported] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const typed = useRef<HTMLInputElement>(null);
  const last = useRef<{ v: string; t: number }>({ v: "", t: 0 });
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  useEffect(() => {
    const check = async () => {
      const B = window.BarcodeDetector;
      if (!B || !navigator.mediaDevices?.getUserMedia) return false;
      const formats = (await B.getSupportedFormats?.()) ?? ["qr_code"];
      return formats.includes("qr_code");
    };
    check().then(setCamSupported, () => setCamSupported(false));
  }, []);

  const handle = useCallback(async (raw: string) => {
    const now = Date.now();
    // The camera sees the same label many times a second: ignore repeats for a moment.
    if (raw === last.current.v && now - last.current.t < 2500) return;
    last.current = { v: raw, t: now };
    setBusy(true);
    try {
      const r = await scanAction(raw, targetRef.current?.code ?? null);
      if (r.kind === "error") setMsg({ tone: "err", text: r.message });
      else if (r.kind === "location") {
        targetRef.current = { code: r.code, path: r.path };
        setTarget(targetRef.current);
        setMsg({ tone: "info", text: `Now moving items into ${r.path}. Scan them one by one.` });
      } else {
        setLog((l) => {
          // Scanning a moved item again shouldn't hide that it was moved this session.
          const prev = l.find((x) => x.tag === r.tag);
          const moved = r.moved || (r.already && !!prev?.moved && prev.path === r.path);
          return [{ ...r, moved, at: now }, ...l.filter((x) => x.tag !== r.tag)].slice(0, 50);
        });
        setMsg(
          r.moved
            ? { tone: "ok", text: `${r.tag} moved to ${r.path}.` }
            : r.already
              ? { tone: "info", text: `${r.tag} is already in ${r.path}.` }
              : { tone: "info", text: `${r.tag}: ${r.name}${r.path ? `, in ${r.path}` : ", no location"}. Scan a shelf label to move things.` },
        );
        if (r.moved && "vibrate" in navigator) navigator.vibrate(60);
      }
    } catch {
      setMsg({ tone: "err", text: "That scan didn't go through. Check the connection and try again." });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!camOn) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    const B = window.BarcodeDetector!;
    const det = new B({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = await det.detect(video.current);
            if (codes[0]?.rawValue) await handle(codes[0].rawValue);
          } catch {
            /* a frame that couldn't be read */
          }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch {
        setMsg({ tone: "err", text: "The camera couldn't start. Allow camera access for this site, or type the code below." });
        setCamOn(false);
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camOn, handle]);

  const moved = log.filter((l) => l.moved).length;

  return (
    <div className="grid gap-4">
      <div className={`flex items-center gap-3 rounded-xl border p-3 ${target ? "border-acc bg-acc/5" : "border-line"}`}>
        <MapPin className={`size-5 flex-none ${target ? "text-acc" : "text-mute"}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-mute">{target ? "Moving items into" : "No shelf picked"}</p>
          <p className="truncate text-[15px] font-semibold">{target ? target.path : "Scan a shelf or bin label first, or scan an item to look it up"}</p>
        </div>
        {target ? (
          <button type="button" onClick={() => {
              targetRef.current = null;
              setTarget(null);
            }} className="grid size-11 flex-none place-items-center rounded-lg hover:bg-panel" aria-label="Stop moving into this shelf">
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {camSupported ? (
        <div className="grid gap-2">
          {camOn ? (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video ref={video} playsInline muted className="aspect-[4/3] w-full object-cover" />
              <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-white/80" aria-hidden />
              {busy ? <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[12px] text-white">Checking…</span> : null}
            </div>
          ) : null}
          <Button type="button" variant={camOn ? "secondary" : "primary"} onClick={() => setCamOn((v) => !v)}>
            {camOn ? <CameraOff className="size-4" aria-hidden /> : <Camera className="size-4" aria-hidden />} {camOn ? "Stop camera" : "Scan with the camera"}
          </Button>
        </div>
      ) : camSupported === false ? (
        <p className="text-[13.5px] text-mute">This browser can&apos;t read QR codes from the camera. Type a code, or use a USB or Bluetooth scanner, which types into the box.</p>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = typed.current?.value.trim();
          if (!v) return;
          last.current = { v: "", t: 0 }; // typed codes always go through
          handle(v);
          typed.current!.value = "";
        }}
        className="flex gap-2"
      >
        <Input ref={typed} name="code" aria-label="Label code" placeholder="L-0004 or TIMS-00012" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={300} />
        <Button variant="secondary" disabled={busy}>
          Go
        </Button>
      </form>

      {msg ? <Alert tone={msg.tone === "ok" ? "ok" : msg.tone === "err" ? "bad" : "neu"}>{msg.text}</Alert> : null}

      {log.length ? (
        <section className="grid gap-2">
          <h2 className="text-[13px] font-semibold text-mute">
            This session · {moved} moved
          </h2>
          <ul className="grid gap-1.5">
            {log.map((l) => (
              <li key={l.tag} className="flex items-center gap-3 rounded-lg border border-line p-2">
                <span className={`size-2.5 flex-none rounded-full ${l.moved ? "bg-acc" : "bg-mute/40"}`} aria-hidden />
                <Link href={`/items/${l.tag}`} className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{l.name}</span>
                  <span className="block truncate text-[12px] text-mute">
                    {l.tag} · {l.moved ? `moved to ${l.path}` : l.already ? "already there" : l.path || "no location"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
