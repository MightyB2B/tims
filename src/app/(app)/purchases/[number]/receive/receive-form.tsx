"use client";

import { useActionState, useState } from "react";
import { Art } from "@/components/art";
import { Alert, Button, ButtonLink, Card, cx, Field, Select } from "@/components/ui";
import { LINE_KIND, money } from "@/lib/labels";
import type { ReceiveState } from "../../actions";

export type ReceiveLine = { id: number; description: string; kind: string; art: string | null; qty: number; receivedQty: number; unitCosts: number[] };

/** Tick what arrived. Each ticked unit becomes an item or a tool (or one lot per line) with its landed cost; supplies are only counted. */
export function ReceiveForm({
  action,
  lines,
  locations,
  cancelHref,
}: {
  action: (prev: ReceiveState, form: FormData) => Promise<ReceiveState>;
  lines: ReceiveLine[];
  locations: { id: number; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const open = lines.filter((l) => l.qty > l.receivedQty);
  const [pick, setPick] = useState<Record<number, { on: boolean; count: number; separate: boolean }>>(() =>
    Object.fromEntries(open.map((l) => [l.id, { on: true, count: l.qty - l.receivedQty, separate: l.qty - l.receivedQty <= 10 }])),
  );
  const set = (id: number, patch: Partial<(typeof pick)[number]>) => setPick((p) => ({ ...p, [id]: { ...p[id], ...patch } }));

  const chosen = open.filter((l) => pick[l.id]?.on && pick[l.id].count > 0);
  const records = (k: string) => chosen.filter((l) => l.kind === k).reduce((s, l) => s + (pick[l.id].separate ? pick[l.id].count : 1), 0);
  const newItems = records("stock") + records("part");
  const newTools = records("tool");
  const supplies = chosen.filter((l) => l.kind === "supply").reduce((s, l) => s + pick[l.id].count, 0);
  const units = chosen.reduce((s, l) => s + pick[l.id].count, 0);
  const summary = [
    newItems ? `${newItems} new ${newItems === 1 ? "item" : "items"}` : null,
    newTools ? `${newTools} new ${newTools === 1 ? "tool" : "tools"}` : null,
    supplies ? `${supplies} ${supplies === 1 ? "supply" : "supplies"}` : null,
  ].filter(Boolean);
  const value = chosen.reduce((s, l) => s + l.unitCosts.slice(l.receivedQty, l.receivedQty + pick[l.id].count).reduce((a, b) => a + b, 0), 0);

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card title="What arrived">
        <ul className="grid gap-3">
          {open.map((l) => {
            const p = pick[l.id];
            const left = l.qty - l.receivedQty;
            const each = l.unitCosts[l.receivedQty] ?? 0;
            return (
              <li key={l.id} className={cx("rounded-xl border p-3 transition", p.on ? "border-acc" : "border-line opacity-70")}>
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="checkbox" aria-label={`${l.description} arrived`} name={`arrived_${l.id}`} checked={p.on} onChange={(e) => set(l.id, { on: e.target.checked })} className="size-6 flex-none accent-[var(--acc)]" />
                  <span className="studio grid size-14 flex-none place-items-center rounded-xl">
                    <Art kind={l.art} className="w-[70%]" />
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate text-[15px] font-medium">{l.description}</b>
                    <span className="text-[13px] text-mute">
                      {l.kind !== "stock" ? <>{LINE_KIND[l.kind]?.label} · </> : null}
                      {left} still to come{l.receivedQty ? ` · ${l.receivedQty} already in` : ""} · {money(each)} landed each
                    </span>
                  </span>
                </label>
                {p.on && left > 1 ? (
                  <div className="mt-3 flex flex-wrap items-center gap-4 pl-9 text-[14px]">
                    <label className="flex items-center gap-2">
                      How many arrived
                      <input
                        type="number"
                        name={`count_${l.id}`}
                        min={0}
                        max={left}
                        value={p.count}
                        onChange={(e) => set(l.id, { count: Math.max(0, Math.min(left, Number(e.target.value) || 0)) })}
                        className="w-20 rounded-lg border border-line bg-bg px-2 py-1.5 text-base"
                      />
                    </label>
                    {l.kind !== "supply" ? (
                      <label className="flex items-center gap-2">
                        <input type="checkbox" name={`separate_${l.id}`} checked={p.separate} onChange={(e) => set(l.id, { separate: e.target.checked })} className="size-5 accent-[var(--acc)]" />
                        A separate {l.kind === "tool" ? "tool" : "item"} for each
                      </label>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <input type="hidden" name={`count_${l.id}`} value={p.count} />
                    {p.separate ? <input type="hidden" name={`separate_${l.id}`} value="on" /> : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="grid content-start gap-4">
        <Card title="Where it's going">
          <Field label="Location" htmlFor="locationId" hint="Optional. You can move things after testing.">
            <Select id="locationId" name="locationId" defaultValue="">
              <option value="">Not shelved yet</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
        </Card>
        <Card title="Summary">
          <p className="text-[15px]">
            <b>{summary.length ? summary.join(", ") : "Nothing ticked"}</b>, worth <b className="tabular-nums">{money(value)}</b> landed.
          </p>
          <p className="mt-1 text-[13px] text-mute">
            Stock starts as Received and untested, so it shows up in the testing queue. Repair parts go straight to In stock. Tools join the tool register, and supplies are only counted. Labels are offered next.
          </p>
        </Card>
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending || units === 0} className="flex-1">
            {pending ? "Receiving…" : summary.length ? `Receive ${summary.join(", ")}` : "Receive"}
          </Button>
          <ButtonLink href={cancelHref} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
