"use client";

import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Alert, Button, ButtonLink, Card, Field, Input } from "@/components/ui";
import type { StepDraft, TemplateFormState } from "../actions";

type Row = StepDraft & { key: number };

export function ChecklistForm({
  action,
  categories,
  initial,
}: {
  action: (prev: TemplateFormState, form: FormData) => Promise<TemplateFormState>;
  categories: { id: number; name: string; usedBy: string | null }[];
  initial: { name: string; steps: StepDraft[]; categoryIds: number[] };
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const start = initial.steps.length ? initial.steps : [{ q: "", hint: "" }];
  const [rows, setRows] = useState<Row[]>(() => start.map((s, i) => ({ ...s, key: i })));
  const [nextKey, setNextKey] = useState(start.length);
  const [cats, setCats] = useState<number[]>(initial.categoryIds);

  // After a failed save the server echoes what was typed, so nothing is lost.
  const [echoed, setEchoed] = useState(state);
  if (state !== echoed) {
    setEchoed(state);
    if (state?.steps) {
      setRows(state.steps.map((s, i) => ({ ...s, key: nextKey + i })));
      setNextKey(nextKey + state.steps.length);
    }
    if (state?.categoryIds) setCats(state.categoryIds);
  }

  const set = (key: number, patch: Partial<StepDraft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const out = [...rs];
      [out[i], out[j]] = [out[j], out[i]];
      return out;
    });
  const add = () => {
    setRows((rs) => [...rs, { q: "", hint: "", key: nextKey }]);
    setNextKey((k) => k + 1);
  };

  return (
    <form action={formAction} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid content-start gap-4">
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <Card>
          <Field label="Name" htmlFor="name" hint="Shown when someone starts a test, e.g. “Console bench check”.">
            <Input id="name" name="name" required maxLength={80} defaultValue={state?.fields?.name ?? initial.name} placeholder="Console bench check" />
          </Field>
        </Card>
        <Card title="Steps" aside={`${rows.filter((r) => r.q.trim()).length} step${rows.filter((r) => r.q.trim()).length === 1 ? "" : "s"}`}>
          <p className="mb-3 text-[13px] text-mute">One yes-or-no question per step. On a phone each step fills the screen, with Pass, Fail and Skip.</p>
          <ol className="grid gap-2">
            {rows.map((r, i) => (
              <li key={r.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[2rem_minmax(0,1fr)_auto]">
                <span className="grid size-8 place-items-center rounded-full bg-panel text-[13px] font-semibold tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <div className="grid gap-2">
                  <Input name="step_q" aria-label={`Step ${i + 1} question`} value={r.q} maxLength={200} onChange={(e) => set(r.key, { q: e.target.value })} placeholder="Powers on and shows a picture?" />
                  <Input name="step_hint" aria-label={`Step ${i + 1} hint`} value={r.hint} maxLength={300} onChange={(e) => set(r.key, { hint: e.target.value })} placeholder="Hint (optional): what to look for" className="text-[14px]" />
                </div>
                <div className="flex gap-1 sm:flex-col">
                  <Button type="button" variant="ghost" className="size-11 px-0" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`}>
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" className="size-11 px-0" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move step ${i + 1} down`}>
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" className="size-11 px-0" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs))} disabled={rows.length === 1} aria-label={`Remove step ${i + 1}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          <Button type="button" variant="secondary" className="mt-3 w-full" onClick={add} disabled={rows.length >= 60}>
            <Plus className="size-4" aria-hidden /> Add a step
          </Button>
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card title="Use it for">
          <p className="mb-3 text-[13px] text-mute">Items in these categories use this checklist, unless their Model names a different one.</p>
          {categories.length ? (
            <ul className="grid gap-1">
              {categories.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-panel">
                    <input type="checkbox" name="category" value={c.id} checked={cats.includes(c.id)} onChange={(e) => setCats((cs) => (e.target.checked ? [...cs, c.id] : cs.filter((x) => x !== c.id)))} className="size-4 accent-[var(--acc)]" />
                    <span className="flex-1 text-[14px]">{c.name}</span>
                    {c.usedBy && !cats.includes(c.id) ? <span className="text-[12px] text-mute">uses {c.usedBy}</span> : null}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-mute">No categories yet.</p>
          )}
        </Card>
        <div className="flex gap-2">
          <Button disabled={pending} className="flex-1">
            {pending ? "Saving…" : "Save checklist"}
          </Button>
          <ButtonLink href="/testing/checklists" variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
