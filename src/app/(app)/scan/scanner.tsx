"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, MapPin, X } from "lucide-react";
import { Alert, Button, Input } from "@/components/ui";
import { cameraSupport, createQrReader, type CameraSupport } from "@/lib/qr-reader";
import { scanAction, type ScanResult } from "./actions";

type Logged = Extract<ScanResult, { kind: "item" }> & { at: number };

/**
 * Scan a shelf's label, then the items going onto it, with the phone's camera (iPhone and Android)
 * or a USB or Bluetooth scanner, which types into the box.
 */
export function Scanner({ initialTarget }: { initialTarget: { code: string; path: string } | null }) {
  const router = useRouter();
  const [target, setTarget] = useState(initialTarget);
  const [log, setLog] = useState<Logged[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [camSupport, setCamSupport] = useState<CameraSupport | null>(null);
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const typed = useRef<HTMLInputElement>(null);
  const last = useRef<{ v: string; t: number }>({ v: "", t: 0 });
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  useEffect(() => {
    // Read after mount: the server can't know what the browser supports.
    Promise.resolve(cameraSupport()).then(setCamSupport);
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
      else if (r.kind === "open") {
        setMsg({ tone: "info", text: `Opening ${r.code}…` });
        router.push(r.href);
      } else if (r.kind === "location") {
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
  }, [router]);

  useEffect(() => {
    if (!camOn) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    (async () => {
      try {
        const [reader, s] = await Promise.all([
          createQrReader(),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
        ]);
        stream = s;
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        setStarting(false);
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const text = await reader.read(video.current);
            if (text) await handle(text);
          } catch {
            /* a frame that couldn't be read */
          }
          timer = window.setTimeout(tick, 200);
        };
        tick();
      } catch (err) {
        const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
        setMsg({
          tone: "err",
          text: denied
            ? "Camera access was refused. Allow it for this site in the browser's settings (on iPhone: Settings › Safari › Camera), or type the code below."
            : "The camera couldn't start. Close other apps using it and try again, or type the code below.",
        });
        setStarting(false);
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

      {camSupport === "ok" ? (
        <div className="grid gap-2">
          {camOn ? (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video ref={video} playsInline muted autoPlay className="aspect-[4/3] w-full object-cover" />
              <div className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[60%] max-h-[75%] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-white/80" aria-hidden />
              {starting ? <span className="absolute inset-0 grid place-items-center text-[14px] text-white/80">Starting the camera…</span> : null}
              {busy ? <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[12px] text-white">Checking…</span> : null}
            </div>
          ) : null}
          <Button
            type="button"
            variant={camOn ? "secondary" : "primary"}
            onClick={() => {
              setStarting(!camOn);
              setCamOn((v) => !v);
            }}
          >
            {camOn ? <CameraOff className="size-4" aria-hidden /> : <Camera className="size-4" aria-hidden />} {camOn ? "Stop camera" : "Scan with the camera"}
          </Button>
          {camOn ? <p className="text-center text-[12.5px] text-mute">Hold the label inside the square, 10 to 20 cm away.</p> : null}
        </div>
      ) : camSupport === "insecure" ? (
        <p className="text-[13.5px] text-mute">The camera only works on the secure (https://) address of TIMS. Open it that way, or type a code below.</p>
      ) : camSupport === "none" ? (
        <p className="text-[13.5px] text-mute">This browser can&apos;t use a camera. Type a code, or use a USB or Bluetooth scanner, which types into the box.</p>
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
                <Link href={l.href} className="min-w-0 flex-1">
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
