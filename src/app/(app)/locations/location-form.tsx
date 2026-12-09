"use client";

import { useActionState, useEffect, useRef } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { LOCATION_KIND_LABEL } from "@/lib/labels";
import type { LocFormState } from "./actions";

export function LocationForm({
  action,
  parentId,
  initial,
  submitLabel,
}: {
  action: (prev: LocFormState, form: FormData) => Promise<LocFormState>;
  parentId?: number | null;
  initial?: { name: string; kind: string; columns: number };
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending && !state?.error && !initial) ref.current?.reset();
    wasPending.current = pending;
  }, [pending, state, initial]);

  return (
    <form ref={ref} action={formAction} className="grid gap-3">
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <Field label="Name" htmlFor={`loc-name-${parentId ?? "top"}`}>
        <Input id={`loc-name-${parentId ?? "top"}`} name="name" required maxLength={60} defaultValue={initial?.name} placeholder={parentId ? "Bin 3" : "Garage"} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind" htmlFor={`loc-kind-${parentId ?? "top"}`}>
          <Select id={`loc-kind-${parentId ?? "top"}`} name="kind" defaultValue={initial?.kind ?? (parentId ? "bin" : "room")}>
            {Object.entries(LOCATION_KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Grid columns" htmlFor={`loc-cols-${parentId ?? "top"}`}>
          <Input id={`loc-cols-${parentId ?? "top"}`} name="columns" type="number" min={1} max={8} defaultValue={initial?.columns ?? 4} />
        </Field>
      </div>
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
