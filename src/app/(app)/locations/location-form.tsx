"use client";

import { useActionState, useId, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { BOX_KINDS, PLACE_KINDS } from "@/lib/location-kinds";
import { LOCATION_KIND_LABEL } from "@/lib/labels";
import { defaultLayout } from "@/lib/location-rules";
import type { LocFormState } from "./actions";

type Action = (prev: LocFormState, form: FormData) => Promise<LocFormState>;
export type ParentOpt = { id: number; label: string };

const TOP = "Top level (not inside anything)";

function KindOptions() {
  return (
    <>
      <optgroup label="Boxes: they move">
        {BOX_KINDS.map((k) => (
          <option key={k} value={k}>
            {LOCATION_KIND_LABEL[k]}
          </option>
        ))}
      </optgroup>
      <optgroup label="Places: they stay put">
        {PLACE_KINDS.map((k) => (
          <option key={k} value={k}>
            {LOCATION_KIND_LABEL[k]}
          </option>
        ))}
      </optgroup>
    </>
  );
}

/**
 * Add or edit a location. When adding, the layout follows the kind (shelving units get rows,
 * everything else a loose pile) until someone picks a layout themselves.
 */
export function LocationForm({
  action,
  submitLabel,
  parents,
  parentId,
  defaultKind = "box",
  initial,
}: {
  action: Action;
  submitLabel: string;
  /** Show a "Goes in" picker with these choices. Leave out to use `parentId` as is. */
  parents?: ParentOpt[];
  parentId?: number | null;
  defaultKind?: string;
  initial?: { name: string; kind: string; layout: string; columns: number; notes: string | null; photo: string | null };
}) {
  const id = useId();
  const editing = Boolean(initial);
  const [kind, setKind] = useState(initial?.kind ?? defaultKind);
  const [layout, setLayout] = useState(initial?.layout ?? defaultLayout(defaultKind));
  const [layoutTouched, setLayoutTouched] = useState(editing);
  const [fileName, setFileName] = useState("");
  // React clears the form's own fields after a successful action; this clears what it can't see.
  const [state, formAction, pending] = useActionState(async (prev: LocFormState, form: FormData) => {
    const result = await action(prev, form);
    if (result?.saved) {
      setFileName("");
      if (!editing) {
        setKind(defaultKind);
        setLayout(defaultLayout(defaultKind));
        setLayoutTouched(false);
      }
    }
    return result;
  }, undefined);

  const extras = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Layout" htmlFor={`${id}-layout`}>
          <Select
            id={`${id}-layout`}
            name="layout"
            value={layout}
            onChange={(e) => {
              setLayout(e.target.value);
              setLayoutTouched(true);
            }}
          >
            <option value="loose">Loose cards</option>
            <option value="rows">Shelf rows</option>
          </Select>
        </Field>
        {layout === "rows" ? (
          <Field label="Per row" htmlFor={`${id}-cols`}>
            <Input id={`${id}-cols`} name="columns" type="number" min={1} max={8} defaultValue={initial?.columns ?? 4} />
          </Field>
        ) : (
          <input type="hidden" name="columns" value={initial?.columns ?? 4} />
        )}
      </div>
      <Field label="Note" htmlFor={`${id}-notes`}>
        <Textarea id={`${id}-notes`} name="notes" maxLength={500} defaultValue={initial?.notes ?? ""} placeholder="Blue tote, cracked lid. Wii parts only." className="min-h-16" />
      </Field>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-photo`} className="studio flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line px-3 text-[14px] text-mute hover:text-ink">
          <ImagePlus className="size-4 flex-none" aria-hidden />
          <span className="truncate">{fileName || (initial?.photo ? "Replace the photo" : "Add a photo of it")}</span>
        </label>
        <input id={`${id}-photo`} name="photo" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
        {initial?.photo ? (
          <label className="flex items-center gap-2 text-[13px] text-mute">
            <input type="checkbox" name="removePhoto" className="size-4 accent-[var(--acc)]" /> Remove the current photo
          </label>
        ) : null}
      </div>
    </>
  );

  return (
    <form action={formAction} className="grid gap-3">
      {parents ? (
        <Field label="Goes in" htmlFor={`${id}-parent`}>
          <Select id={`${id}-parent`} name="parentId" defaultValue={parentId ?? ""}>
            <option value="">{TOP}</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      ) : parentId ? (
        <input type="hidden" name="parentId" value={parentId} />
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind" htmlFor={`${id}-kind`}>
          <Select
            id={`${id}-kind`}
            name="kind"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              if (!layoutTouched) setLayout(defaultLayout(e.target.value));
            }}
          >
            <KindOptions />
          </Select>
        </Field>
        <Field label="Name" htmlFor={`${id}-name`}>
          <Input id={`${id}-name`} name="name" required maxLength={60} defaultValue={initial?.name} placeholder={kind === "room" ? "Garage" : `${LOCATION_KIND_LABEL[kind] ?? "Box"} 1`} />
        </Field>
      </div>
      {editing ? (
        extras
      ) : (
        <details className="group">
          <summary className="cursor-pointer text-[13px] text-mute hover:text-ink">Layout, note and photo</summary>
          <div className="mt-3 grid gap-3">{extras}</div>
        </details>
      )}
      {state?.error ? <Alert>{state.error}</Alert> : null}
      {state?.saved && editing && !pending ? <Alert tone="ok">Saved.</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

/** Move a location, and everything in it, somewhere else. */
export function MoveForm({ action, parents, current }: { action: Action; parents: ParentOpt[]; current: number | null }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="grid gap-3">
      <Field label="Move it, and everything in it, to" htmlFor={`${id}-to`}>
        <Select id={`${id}-to`} name="parentId" defaultValue={current ?? ""} key={current ?? "top"}>
          <option value="">{TOP}</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      {state?.error ? <Alert>{state.error}</Alert> : null}
      {state?.saved && !pending ? <Alert tone="ok">Moved.</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Moving…" : "Move"}
      </Button>
    </form>
  );
}
