"use client";

import { useActionState } from "react";
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { CONTACT_PREF } from "@/lib/labels";
import { formKey } from "@/components/form-key";
import type { FormState } from "./actions";

/** Add or edit a customer. Phone or email is required, so you can tell them it's ready. */
export function CustomerForm({
  action,
  initial,
  submitLabel,
  cancelHref,
  onCancel,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial: Record<string, string>;
  submitLabel: string;
  cancelHref?: string;
  onCancel?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  // Remounted after each answer, so selects show the values sent back (a form reset would restore their first value).
  return (
    <form key={formKey(state)} action={formAction} className="grid gap-4">
      <Field label="Name" htmlFor="c-name">
        <Input id="c-name" name="name" required maxLength={120} defaultValue={v.name} autoComplete="off" autoFocus={!v.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone" htmlFor="c-phone">
          <Input id="c-phone" name="phone" type="tel" maxLength={40} defaultValue={v.phone} autoComplete="off" autoFocus={!!v.name && !v.phone} />
        </Field>
        <Field label="Email" htmlFor="c-email">
          <Input id="c-email" name="email" type="email" maxLength={200} defaultValue={v.email} autoComplete="off" />
        </Field>
        <Field label="Contact them by" htmlFor="c-pref">
          <Select id="c-pref" name="contactPref" defaultValue={v.contactPref ?? "phone"}>
            {Object.entries(CONTACT_PREF).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Address" htmlFor="c-address" hint="Optional. For pickups and returns by post.">
          <Input id="c-address" name="address" maxLength={300} defaultValue={v.address} autoComplete="off" />
        </Field>
      </div>
      <Field label="Notes" htmlFor="c-notes">
        <Textarea id="c-notes" name="notes" maxLength={4000} defaultValue={v.notes} placeholder="Anything worth remembering next time they come in." />
      </Field>
      {state?.error ? <Alert>{state.error}</Alert> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : cancelHref ? (
          <ButtonLink href={cancelHref} variant="secondary">
            Cancel
          </ButtonLink>
        ) : null}
      </div>
    </form>
  );
}
