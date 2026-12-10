"use client";

import { useActionState } from "react";
import { Alert, Button, ButtonLink, Card, Field, Input, Textarea } from "@/components/ui";
import type { FormState } from "./actions";

/** Charges, dates, intake details and repair notes for an existing ticket. */
export function TicketEditForm({ action, initial, cancelHref }: { action: (prev: FormState, form: FormData) => Promise<FormState>; initial: Record<string, string>; cancelHref: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-4">
        <Card title="The repair">
          <div className="grid gap-4">
            <Field label="The problem" htmlFor="issue">
              <Textarea id="issue" name="issue" required maxLength={2000} defaultValue={v.issue} />
            </Field>
            <Field label="Repair notes" htmlFor="resolution" hint="What you found and what you did. Printed on the receipt once it's collected.">
              <Textarea id="resolution" name="resolution" maxLength={4000} defaultValue={v.resolution} />
            </Field>
            <Field label="Condition when it came in" htmlFor="condition">
              <Textarea id="condition" name="condition" maxLength={2000} defaultValue={v.condition} />
            </Field>
            <Field label="Accessories left" htmlFor="accessories">
              <Input id="accessories" name="accessories" maxLength={300} defaultValue={v.accessories} />
            </Field>
          </div>
        </Card>
      </div>
      <div className="grid content-start gap-4">
        <Card title="Price and timing">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field label="Labour" htmlFor="labour" hint="Added to the parts you charge for.">
              <Input id="labour" name="labour" inputMode="decimal" defaultValue={v.labour} placeholder="0.00" />
            </Field>
            <Field label="Estimate" htmlFor="estimate">
              <Input id="estimate" name="estimate" inputMode="decimal" defaultValue={v.estimate} placeholder="0.00" />
            </Field>
            <Field label="Promised by" htmlFor="promisedAt">
              <Input id="promisedAt" name="promisedAt" type="date" defaultValue={v.promisedAt} />
            </Field>
            <Field label="Warranty (days)" htmlFor="warrantyDays">
              <Input id="warrantyDays" name="warrantyDays" type="number" min={0} max={3650} defaultValue={v.warrantyDays} />
            </Field>
          </div>
        </Card>
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="flex-1">
            {pending ? "Saving…" : "Save"}
          </Button>
          <ButtonLink href={cancelHref} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
