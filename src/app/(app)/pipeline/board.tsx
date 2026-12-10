"use client";

import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { DndContext, type DragEndEvent, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { Art } from "@/components/art";
import { Alert, cx } from "@/components/ui";
import { money, STATUS, TEST } from "@/lib/labels";
import { type DoneTarget, type ItemLane, MOVE_TARGETS, type MoveTarget } from "@/lib/pipeline";
import { moveItemAction } from "./actions";

export type BoardItem = {
  tag: string;
  name: string;
  costCents: number;
  quantity: number;
  coverPhotoId: string | null;
  art: string | null;
  testResult: string;
  status: string;
};

type Lane = { status: ItemLane; items: BoardItem[]; count: number };
type Done = { status: DoneTarget; count: number };

/** Colour means status: the lane's top edge uses the status colour. */
const LANE_EDGE: Record<MoveTarget, string> = {
  received: "border-t-line",
  testing: "border-t-amb",
  in_stock: "border-t-acc",
  for_parts: "border-t-red",
};

export function Board({ orderLanes, lanes: initial, done: initialDone, canEdit, perLane }: { orderLanes: ReactNode; lanes: Lane[]; done: Done[]; canEdit: boolean; perLane: number }) {
  // Local copy for instant feedback; the server's answer replaces it on the next render.
  const [lanes, setLanes] = useState(initial);
  const [done, setDone] = useState(initialDone);
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    setLanes(initial);
    setDone(initialDone);
  }
  const [active, setActive] = useState<BoardItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
  );

  function move(tag: string, to: MoveTarget) {
    const from = lanes.find((l) => l.items.some((i) => i.tag === tag));
    if (!from || from.status === to) return;
    const it = from.items.find((i) => i.tag === tag)!;
    const before = { lanes, done };
    setError(null);
    setLanes((ls) =>
      ls.map((l) =>
        l.status === from.status
          ? { ...l, items: l.items.filter((i) => i.tag !== tag), count: l.count - 1 }
          : l.status === to
            ? { ...l, items: [{ ...it, status: to }, ...l.items], count: l.count + 1 }
            : l,
      ),
    );
    setDone((ds) => ds.map((d) => (d.status === to ? { ...d, count: d.count + 1 } : d)));
    const undo = (msg: string) => {
      setLanes(before.lanes);
      setDone(before.done);
      setError(msg);
    };
    startTransition(async () => {
      try {
        const r = await moveItemAction(tag, to);
        if (!r.ok) undo(r.error);
      } catch {
        undo("Couldn't move it. Check your connection and try again.");
      }
    });
  }

  function onDragEnd(e: DragEndEvent) {
    setActive(null);
    const to = e.over?.id;
    if (typeof to === "string" && (MOVE_TARGETS as readonly string[]).includes(to)) move(String(e.active.id), to as MoveTarget);
  }

  return (
    <>
      {error ? (
        <div className="mb-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <DndContext
        id="pipeline-board"
        sensors={sensors}
        onDragStart={(e) => setActive(lanes.flatMap((l) => l.items).find((i) => i.tag === e.active.id) ?? null)}
        onDragCancel={() => setActive(null)}
        onDragEnd={onDragEnd}
        accessibility={{
          screenReaderInstructions: { draggable: "To move an item, use its Move menu, or drag it to another lane." },
        }}
      >
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
          {orderLanes}
          {lanes.map((l) => (
            <ItemLaneColumn key={l.status} lane={l} canEdit={canEdit} perLane={perLane} onMove={move} />
          ))}
          <DoneStrip done={done} canEdit={canEdit} />
        </div>
        <DragOverlay dropAnimation={null}>{active ? <Card it={active} lifted /> : null}</DragOverlay>
      </DndContext>
    </>
  );
}

function ItemLaneColumn({ lane, canEdit, perLane, onMove }: { lane: Lane; canEdit: boolean; perLane: number; onMove: (tag: string, to: MoveTarget) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: lane.status, disabled: !canEdit });
  const label = STATUS[lane.status].label;
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      className={cx("flex min-w-[220px] flex-1 basis-0 flex-col rounded-2xl border border-t-[3px] bg-panel/60 transition", LANE_EDGE[lane.status], isOver ? "border-acc bg-accbg/40" : "border-line")}
    >
      <header className="px-3 pb-2 pt-3">
        <h2 className="text-[14px] font-semibold">
          <Link href={`/items?status=${lane.status}`} className="hover:underline">
            {label}
          </Link>{" "}
          <span className="font-normal text-mute">{lane.count}</span>
        </h2>
      </header>
      <div className="grid min-h-24 content-start gap-2 px-2 pb-2">
        {lane.items.length ? lane.items.map((it) => <DraggableCard key={it.tag} it={it} canEdit={canEdit} onMove={onMove} />) : <p className="px-1 py-6 text-center text-[13px] text-mute">{canEdit ? "Drop items here" : "Nothing here"}</p>}
        {lane.count > lane.items.length && lane.items.length >= perLane ? (
          <Link href={`/items?status=${lane.status}`} className="rounded-xl px-2 py-2 text-center text-[13px] text-mute hover:text-ink">
            See all {lane.count}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

/** Where finished items go. Drop targets with a count only, so the board never fills up with stock. */
function DoneStrip({ done, canEdit }: { done: Done[]; canEdit: boolean }) {
  return (
    <section aria-label="Done" className="flex w-[180px] flex-none flex-col gap-2">
      <h2 className="px-1 pt-3 text-[14px] font-semibold">Done</h2>
      {done.map((d) => (
        <DoneTargetBox key={d.status} d={d} canEdit={canEdit} />
      ))}
    </section>
  );
}

function DoneTargetBox({ d, canEdit }: { d: Done; canEdit: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: d.status, disabled: !canEdit });
  const label = STATUS[d.status].label;
  return (
    <div
      ref={setNodeRef}
      className={cx("flex min-h-24 flex-col justify-center gap-1 rounded-2xl border border-t-[3px] bg-panel/60 px-3 py-3 transition", LANE_EDGE[d.status], isOver ? "border-acc bg-accbg/40" : "border-line")}
    >
      <Link href={`/items?status=${d.status}`} className="text-[14px] font-semibold hover:underline">
        {label} <span className="font-normal text-mute">{d.count}</span>
      </Link>
      {canEdit ? <span className="text-[12px] text-mute">Drop here when it&apos;s done</span> : null}
    </div>
  );
}

function DraggableCard({ it, canEdit, onMove }: { it: BoardItem; canEdit: boolean; onMove: (tag: string, to: MoveTarget) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: it.tag, disabled: !canEdit });
  // A drag that ends over the card itself must not also open it.
  const dragged = useRef(false);
  useEffect(() => {
    if (isDragging) dragged.current = true;
  }, [isDragging]);
  return (
    <div ref={setNodeRef} {...(canEdit ? listeners : {})} {...(canEdit ? attributes : {})} role={undefined} tabIndex={-1} className={cx("touch-manipulation", isDragging && "opacity-30")}>
      <Card
        it={it}
        onClick={(e) => {
          if (dragged.current) {
            e.preventDefault();
            dragged.current = false;
          }
        }}
        footer={
          canEdit ? (
            <label className="flex items-center gap-1.5 px-2.5 pb-2 text-[12px] text-mute">
              <span className="sr-only">Move {it.tag} to</span>
              <span aria-hidden>Move to</span>
              <select
                aria-label={`Move ${it.tag} to`}
                value={it.status}
                onChange={(e) => onMove(it.tag, e.target.value as MoveTarget)}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                className="min-h-8 flex-1 rounded-md border border-line bg-bg px-1.5 text-[12px]"
              >
                {MOVE_TARGETS.map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s].label}
                  </option>
                ))}
              </select>
            </label>
          ) : null
        }
      />
    </div>
  );
}

function Card({ it, lifted, onClick, footer }: { it: BoardItem; lifted?: boolean; onClick?: (e: React.MouseEvent) => void; footer?: ReactNode }) {
  const tr = TEST[it.testResult];
  return (
    <div className={cx("overflow-hidden rounded-xl border border-line bg-win", lifted ? "rotate-1 shadow-[0_16px_32px_-12px_rgba(0,0,0,.5)]" : "hover:shadow-[0_8px_20px_-14px_rgba(0,0,0,.45)]")}>
      <Link href={`/items/${it.tag}`} onClick={onClick} draggable={false} className="flex items-center gap-2.5 p-2">
        <span className="studio grid size-14 flex-none place-items-center overflow-hidden rounded-lg">
          {it.coverPhotoId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/photos/${it.coverPhotoId}?s=t`} alt="" draggable={false} loading="lazy" className="size-full object-cover" />
          ) : (
            <Art kind={it.art} className="w-[70%]" />
          )}
        </span>
        <span className="grid min-w-0 gap-0.5 text-[13px] leading-snug">
          <b className="truncate font-medium">{it.name}</b>
          <span className="flex items-center gap-1.5 text-[12px] text-mute">
            <span className="font-mono">{it.tag}</span>
            <span className="tabular-nums">· {money(it.costCents)}</span>
            {it.quantity > 1 ? <span>· ×{it.quantity}</span> : null}
          </span>
          {it.testResult !== "untested" && tr ? (
            <span className={cx("text-[12px]", tr.tone === "ok" ? "text-acc" : tr.tone === "bad" ? "text-red" : "text-amb")}>{tr.label}</span>
          ) : null}
        </span>
      </Link>
      {footer}
    </div>
  );
}
