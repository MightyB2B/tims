"use client";

import { useActionState, useMemo, useState } from "react";
import { Cpu, Plus, Trash2 } from "lucide-react";
import { Alert, Button, ButtonLink, Card, cx, Field, Input, Select } from "@/components/ui";
import { money, PART_COLORS, parseMoney } from "@/lib/labels";
import { partOutCosts } from "@/lib/testing";
import type { PartOutState, PartRow } from "./actions";

type Opt = { id: number; label: string };
type Row = PartRow & { key: number };

export function PartOutForm({
  action,
  parent,
  categories,
  locations,
  initialRows,
  icCategoryId,
}: {
  action: (prev: PartOutState, form: FormData) => Promise<PartOutState>;
  parent: { tag: string; name: string; costCents: number; allocatedCents: number; locationId: number | null };
  categories: Opt[];
  locations: Opt[];
  initialRows: PartRow[];
  icCategoryId: number | null;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const blank = (key: number, kind: "part" | "ic"): Row => ({ key, name: "", kind, categoryId: kind === "ic" && icCategoryId ? String(icCategoryId) : "", partNumber: "", marking: "", value: "" });
  const [rows, setRows] = useState<Row[]>(() => (initialRows.length ? initialRows.map((r, i) => ({ ...r, key: i })) : [blank(0, "part")]));
  const [nextKey, setNextKey] = useState(Math.max(1, initialRows.length));
  const [echoed, setEchoed] = useState(state);
  if (state !== echoed) {
    setEchoed(state);
    if (state?.rows) {
      setRows(state.rows.map((r, i) => ({ ...r, key: nextKey + i })));
      setNextKey(nextKey + state.rows.length);
    }
  }
  const f = state?.fields;
  const set = (key: number, patch: Partial<PartRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = (kind: "part" | "ic") => {
    setRows((rs) => [...rs, blank(nextKey, kind)]);
    setNextKey((k) => k + 1);
  };

  // Live preview of the cost split, using the same function as the server.
  const split = useMemo(() => {
    const live = rows.map((r) => (r.name.trim() ? (parseMoney(r.value) ?? 0) : null));
    const named = live.filter((v): v is number => v !== null);
    const { pool, costs } = partOutCosts(parent.costCents, parent.allocatedCents, named);
    let k = 0;
    return { pool, per: live.map((v) => (v === null ? null : costs[k++])) };
  }, [rows, parent.costCents, parent.allocatedCents]);
  const named = rows.filter((r) => r.name.trim()).length;

  return (
    <form action={formAction} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid content-start gap-4">
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <Card title="Parts to pull" aside={named || undefined}>
          <ul className="grid gap-2">
            {rows.map((r, i) => {
              const cost = split.per[i];
              return (
                <li key={r.key} className="grid gap-2 rounded-xl border border-line p-3" style={{ borderLeft: `4px solid ${PART_COLORS[i % PART_COLORS.length]}` }}>
                  <input type="hidden" name="p_kind" value={r.kind} />
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_6.5rem_2.75rem]">
                    <Input name="p_name" aria-label={`Part ${i + 1} name`} value={r.name} maxLength={120} onChange={(e) => set(r.key, { name: e.target.value })} placeholder={r.kind === "ic" ? "NAND flash" : "DVD drive"} />
                    <Select name="p_category" aria-label={`Part ${i + 1} category`} value={r.categoryId} onChange={(e) => set(r.key, { categoryId: e.target.value })}>
                      <option value="">No category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                    <Input name="p_value" aria-label={`Part ${i + 1} rough value`} inputMode="decimal" value={r.value} maxLength={12} onChange={(e) => set(r.key, { value: e.target.value })} placeholder="Value" />
                    <Button type="button" variant="ghost" className="size-11 px-0" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs))} disabled={rows.length === 1} aria-label={`Remove part ${i + 1}`}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                  <div className={cx("grid gap-2", r.kind === "ic" ? "sm:grid-cols-2" : "hidden")}>
                    <Input name="p_partNumber" aria-label={`Part ${i + 1} part number`} value={r.partNumber} maxLength={60} onChange={(e) => set(r.key, { partNumber: e.target.value })} placeholder="Part number, e.g. K9F1G08U0B" className="font-mono" />
                    <Input name="p_marking" aria-label={`Part ${i + 1} chip marking`} value={r.marking} maxLength={120} onChange={(e) => set(r.key, { marking: e.target.value })} placeholder="Marking on the chip" className="font-mono" />
                  </div>
                  <span className="flex items-center gap-2 text-[12.5px] text-mute">
                    {r.kind === "ic" ? <Cpu className="size-3.5" aria-hidden /> : null}
                    {r.kind === "ic" ? "Chip" : "Part"}
                    {cost !== null ? <span className="ml-auto tabular-nums">gets {money(cost)} of the cost</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="secondary" onClick={() => add("part")} disabled={rows.length >= 40}>
              <Plus className="size-4" aria-hidden /> Add a part
            </Button>
            <Button type="button" variant="secondary" onClick={() => add("ic")} disabled={rows.length >= 40}>
              <Cpu className="size-4" aria-hidden /> Add a chip
            </Button>
          </div>
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card title="The cost split">
          <p className="mb-3 text-[13px] text-mute">
            {parent.allocatedCents
              ? `${money(parent.costCents)} cost, ${money(parent.allocatedCents)} already carried by earlier parts. The other ${money(split.pool)} is split by the values you enter.`
              : `${money(parent.costCents)} is split between the parts by the values you enter, or equally if you leave them blank.`}
          </p>
          {named ? (
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-panel" role="img" aria-label="How the cost is split">
              {rows.map((r, i) =>
                split.per[i] !== null ? <i key={r.key} className="block" title={`${r.name}: ${money(split.per[i]!)}`} style={{ flexGrow: Math.max(split.per[i]!, 1), background: PART_COLORS[i % PART_COLORS.length] }} /> : null,
              )}
            </div>
          ) : null}
        </Card>
        <Card title="After">
          <div className="grid gap-3">
            <Field label="New parts go to" htmlFor="status">
              <Select id="status" name="status" defaultValue={f?.status || "in_stock"}>
                <option value="in_stock">In stock</option>
                <option value="received">The testing queue</option>
                <option value="for_parts">For parts</option>
              </Select>
            </Field>
            <Field label="Stored at" htmlFor="locationId">
              <Select id="locationId" name="locationId" defaultValue={f ? f.locationId : parent.locationId ? String(parent.locationId) : ""}>
                <option value="">Not stored yet</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px]">
              <input type="checkbox" name="finish" defaultChecked={f ? f.finish === "on" : true} className="size-4 accent-[var(--acc)]" />
              <span>
                Mark <span className="font-mono">{parent.tag}</span> as Parted out
              </span>
            </label>
          </div>
        </Card>
        <div className="flex gap-2">
          <Button disabled={pending || !named} className="flex-1">
            {pending ? "Creating parts…" : `Create ${named || ""} part${named === 1 ? "" : "s"}`}
          </Button>
          <ButtonLink href={`/items/${parent.tag}`} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
