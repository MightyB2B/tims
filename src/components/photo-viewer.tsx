"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import { cx } from "@/components/ui";

const HOVER_ZOOM = 2.5;
const VIEWER_ZOOM = 3;

/** Where the pointer is over an element, in percent, for transform-origin. */
function originAt(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  return { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) };
}

/**
 * A photo that magnifies under the mouse, like a shop's product photo. Touch screens skip the
 * magnifier: a tap opens the full-screen viewer, where pinch-zoom works.
 */
export function ZoomPhoto({ id, onOpen }: { id: string; onOpen: () => void }) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const track = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse") setZoom(originAt(e));
  };
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerEnter={track}
      onPointerMove={track}
      onPointerLeave={() => setZoom(null)}
      aria-label="View photo full screen"
      className="absolute inset-0 cursor-zoom-in overflow-hidden"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/photos/${id}`}
        alt=""
        draggable={false}
        className={cx("size-full object-contain", !zoom && "transition-transform duration-150")}
        style={zoom ? { transform: `scale(${HOVER_ZOOM})`, transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
      />
    </button>
  );
}

/** Full-screen photo viewer: arrows, thumbnails, click to zoom in and move the mouse to look around. */
export function PhotoViewer({ photos, index, onIndex, onClose }: { photos: string[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const swipe = useRef<number | null>(null);
  const id = photos[index];
  const many = photos.length > 1;
  const go = (step: number) => {
    setZoom(null);
    onIndex((index + step + photos.length) % photos.length);
  };

  // No close() on cleanup: removing the dialog ends the modal, and a close event would reach onClose late.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" && many) go(-1);
        if (e.key === "ArrowRight" && many) go(1);
      }}
      aria-label="Photos"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black"
    >
      <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="flex items-center justify-between gap-2 p-3">
          <span className="text-[13px] text-white/70">{many ? `${index + 1} / ${photos.length}` : ""}</span>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setZoom(zoom ? null : { x: 50, y: 50 })} aria-label={zoom ? "Zoom out" : "Zoom in"} className="grid size-10 place-items-center rounded-full hover:bg-white/10">
              {zoom ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
            </button>
            <button type="button" onClick={() => ref.current?.close()} aria-label="Close" autoFocus className="grid size-10 place-items-center rounded-full hover:bg-white/10">
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="relative overflow-hidden">
          <div
            className={cx("size-full touch-pinch-zoom", zoom ? "cursor-zoom-out" : "cursor-zoom-in")}
            onClick={(e) => {
              if (zoom) return setZoom(null);
              const r = e.currentTarget.getBoundingClientRect();
              setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
            }}
            onPointerMove={(e) => {
              if (zoom && e.pointerType === "mouse") setZoom(originAt(e));
            }}
            onPointerDown={(e) => {
              if (e.pointerType !== "mouse" && !zoom) swipe.current = e.clientX;
            }}
            onPointerUp={(e) => {
              if (swipe.current === null) return;
              const dx = e.clientX - swipe.current;
              swipe.current = null;
              if (many && Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={id}
              src={`/photos/${id}`}
              alt=""
              draggable={false}
              className="size-full select-none object-contain"
              style={zoom ? { transform: `scale(${VIEWER_ZOOM})`, transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
            />
          </div>
          {many ? (
            <>
              <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 hover:bg-black/70">
                <ChevronLeft className="size-6" />
              </button>
              <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 hover:bg-black/70">
                <ChevronRight className="size-6" />
              </button>
            </>
          ) : null}
        </div>

        {many ? (
          <div className="flex justify-center gap-2 overflow-x-auto p-3">
            {photos.map((p, i) => (
              <button
                key={p}
                type="button"
                onClick={() => (setZoom(null), onIndex(i))}
                aria-label={`Photo ${i + 1}`}
                aria-current={i === index}
                className={cx("size-14 shrink-0 overflow-hidden rounded-md opacity-60 hover:opacity-100", i === index && "opacity-100 ring-2 ring-white")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/photos/${p}?s=t`} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
