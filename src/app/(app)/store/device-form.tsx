"use client";

import { useActionState } from "react";
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { DEVICE_KIND } from "@/lib/labels";
import { formKey } from "@/components/form-key";
import type { FormState } from "./actions";

/** Add or edit a customer's device. Passcodes are never asked for or stored. */
export function DeviceForm({
  action,
  initial,
  submitLabel,
  withTicket,
  cancelHref,
  onCancel,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial: Record<string, string>;
  submitLabel: string;
  withTicket?: boolean;
  cancelHref?: string;
  onCancel?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  // Remounted after each answer, so selects show the values sent back (a form reset would restore their first value).
  return (
    <form key={formKey(state)} action={formAction} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind" htmlFor="d-kind">
          <Select id="d-kind" name="kind" defaultValue={v.kind ?? "phone"}>
            {Object.entries(DEVICE_KIND).map(([k, d]) => (
              <option key={k} value={k}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Brand" htmlFor="d-brand">
          <Input id="d-brand" name="brand" maxLength={60} defaultValue={v.brand} placeholder="Apple" />
        </Field>
        <Field label="Model" htmlFor="d-model">
          <Input id="d-model" name="model" required maxLength={120} defaultValue={v.model} placeholder="iPhone 13" autoFocus={!v.model} />
        </Field>
        <Field label="Colour" htmlFor="d-color">
          <Input id="d-color" name="color" maxLength={40} defaultValue={v.color} />
        </Field>
        <Field label="Serial number" htmlFor="d-serial">
          <Input id="d-serial" name="serial" maxLength={80} defaultValue={v.serial} className="font-mono" />
        </Field>
        <Field label="IMEI" htmlFor="d-imei" hint="Phones only. Dial *#06# to show it.">
          <Input id="d-imei" name="imei" inputMode="numeric" maxLength={20} defaultValue={v.imei} className="font-mono" />
        </Field>
      </div>
      <Field label="Notes" htmlFor="d-notes">
        <Textarea id="d-notes" name="notes" maxLength={2000} defaultValue={v.notes} placeholder="Case, past repairs, anything that helps tell it apart." />
      </Field>
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        {withTicket ? (
          <Button type="submit" name="then" value="ticket" disabled={pending}>
            {pending ? "Saving…" : "Add and check it in"}
          </Button>
        ) : null}
        <Button type="submit" variant={withTicket ? "secondary" : "primary"} disabled={pending}>
          {pending && !withTicket ? "Saving…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : cancelHref ? (
          <ButtonLink href={cancelHref} variant="ghost">
            Cancel
          </ButtonLink>
        ) : null}
      </div>
    </form>
  );
}
