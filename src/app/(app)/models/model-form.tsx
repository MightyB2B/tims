"use client";

import { useActionState, useState } from "react";
import { Cpu, Plus, Trash2 } from "lucide-react";
import { Alert, Button, ButtonLink, Card, Field, Input, Select, Textarea } from "@/components/ui";
import type { ModelFormState, PartDraft } from "../testing/actions";

type Opt = { id: number; label: string };
type Row = PartDraft & { key: number };
const blank = (key: number): Row => ({ key, name: "", kind: "part", categoryId: "", value: "" });

export function ModelForm({
  action,
  categories,
  templates,
  initial,
  initialParts,
  submitLabel,
}: {
  action: (prev: ModelFormState, form: FormData) => Promise<ModelFormState>;
  categories: Opt[];
  templates: Opt[];
  initial: Record<string, string>;
  initialParts: PartDraft[];
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  const [rows, setRows] = useState<Row[]>(() => initialParts.map((p, i) => ({ ...p, key: i })));
  const [nextKey, setNextKey] = useState(initialParts.length);
  const [echoed, setEchoed] = useState(state);
  if (state !== echoed) {
    setEchoed(state);
    if (state?.parts) {
      setRows(state.parts.map((p, i) => ({ ...p, key: nextKey + i })));
      setNextKey(nextKey + state.parts.length);
    }
  }
  const set = (key: number, patch: Partial<PartDraft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = (kind: "part" | "ic") => {
    setRows((rs) => [...rs, { ...blank(nextKey), kind }]);
    setNextKey((k) => k + 1);
  };

  return (
    <form action={formAction} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid content-start gap-4">
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <Card title="The model">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Brand" htmlFor="brand">
              <Input id="brand" name="brand" maxLength={60} defaultValue={v.brand} placeholder="Nintendo" />
            </Field>
            <Field label="Name" htmlFor="name">
              <Input id="name" name="name" required maxLength={80} defaultValue={v.name} placeholder="Wii" />
            </Field>
            <Field label="Model number" htmlFor="modelNumber">
              <Input id="modelNumber" name="modelNumber" maxLength={40} defaultValue={v.modelNumber} placeholder="RVL-001" />
            </Field>
            <Field label="Category" htmlFor="categoryId">
              <Select id="categoryId" name="categoryId" defaultValue={v.categoryId ?? ""}>
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="mt-3">
            <Field label="Notes" htmlFor="notes">
              <Textarea id="notes" name="notes" maxLength={4000} defaultValue={v.notes} placeholder="Revisions, common faults, what to check first…" />
            </Field>
          </div>
        </Card>

        <Card title="Parts it usually yields" aside={rows.filter((r) => r.name.trim()).length || undefined}>
          <p className="mb-3 text-[13px] text-mute">The part-out wizard starts with these. The rough values set how the item&apos;s cost is split between its parts.</p>
          {rows.length ? (
            <ul className="grid gap-2">
              {rows.map((r, i) => (
                <li key={r.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[2.75rem_minmax(0,1fr)_9rem_6.5rem_2.75rem] sm:items-center">
                  <input type="hidden" name="part_kind" value={r.kind} />
                  <span className="grid size-11 place-items-center rounded-lg bg-panel text-[11px] font-semibold text-mute" title={r.kind === "ic" ? "Chip" : "Part"}>
                    {r.kind === "ic" ? <Cpu className="size-4" aria-label="Chip" /> : i + 1}
                  </span>
                  <Input name="part_name" aria-label={`Part ${i + 1} name`} value={r.name} maxLength={120} onChange={(e) => set(r.key, { name: e.target.value })} placeholder={r.kind === "ic" ? "NAND flash" : "DVD drive"} />
                  <Select name="part_category" aria-label={`Part ${i + 1} category`} value={r.categoryId} onChange={(e) => set(r.key, { categoryId: e.target.value })}>
                    <option value="">No category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                  <Input name="part_value" aria-label={`Part ${i + 1} rough value`} inputMode="decimal" value={r.value} maxLength={12} onChange={(e) => set(r.key, { value: e.target.value })} placeholder="0.00" />
                  <Button type="button" variant="ghost" className="size-11 px-0" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove part ${i + 1}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-3 py-5 text-center text-[14px] text-mute">No parts yet. Add the boards, drives and chips worth pulling.</p>
          )}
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
        <Card title="Testing">
          <Field label="Checklist" htmlFor="testTemplateId" hint="Overrides the category's checklist for items of this model.">
            <Select id="testTemplateId" name="testTemplateId" defaultValue={v.testTemplateId ?? ""}>
              <option value="">Use the category&apos;s</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
        </Card>
        <div className="flex gap-2">
          <Button disabled={pending} className="flex-1">
            {pending ? "Saving…" : submitLabel}
          </Button>
          <ButtonLink href="/models" variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
