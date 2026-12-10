"use client";

import { useActionState, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { EXPENSE_CATEGORY, EXPENSE_METHOD } from "@/lib/labels";
import { PhotoPreview } from "../items/item-form";
import { formKey } from "@/components/form-key";
import type { FormState } from "./actions";

/** Add or edit an expense. Laid out like the purchase form's header, with the receipt photo on the right. */
export function ExpenseForm({
  action,
  initial,
  submitLabel,
  cancelHref,
  withPhotos,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial: Record<string, string>;
  submitLabel: string;
  cancelHref: string;
  withPhotos?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  const [previews, setPreviews] = useState<File[]>([]);
  // Remounted after each answer, so selects show the values sent back (a form reset would restore their first value).
  return (
    <form key={formKey(state)} action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Paid to" htmlFor="vendor">
            <Input id="vendor" name="vendor" required maxLength={120} defaultValue={v.vendor} placeholder="Landlord, Adobe, Uline…" autoFocus={!v.vendor} />
          </Field>
          <Field label="Amount" htmlFor="amount">
            <Input id="amount" name="amount" inputMode="decimal" required defaultValue={v.amount} placeholder="0.00" />
          </Field>
          <Field label="Category" htmlFor="category">
            <Select id="category" name="category" defaultValue={v.category ?? "other"}>
              {Object.entries(EXPENSE_CATEGORY).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date paid" htmlFor="spentAt">
            <Input id="spentAt" name="spentAt" type="date" required defaultValue={v.spentAt} />
          </Field>
          <Field label="Paid by" htmlFor="method">
            <Select id="method" name="method" defaultValue={v.method ?? "card"}>
              {Object.entries(EXPENSE_METHOD).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="What for" htmlFor="description">
            <Input id="description" name="description" maxLength={200} defaultValue={v.description} placeholder="December rent" />
          </Field>
        </div>
        <Field label="Notes" htmlFor="notes">
          <Textarea id="notes" name="notes" maxLength={4000} defaultValue={v.notes} />
        </Field>
        <p className="text-[13px] text-mute">Buying stock, parts, tools or supplies? Log it as a purchase order instead, so what you bought is tracked too. Expenses are for everything else.</p>
      </div>
      <div className="grid content-start gap-4">
        {withPhotos ? (
          <div className="grid gap-2">
            <label htmlFor="photos" className="studio grid min-h-36 cursor-pointer place-items-center rounded-2xl border border-dashed border-line p-4 text-center text-[14px] text-mute hover:text-ink">
              <span className="grid justify-items-center gap-1">
                <ImagePlus className="size-6" aria-hidden />
                <b className="font-medium text-ink">Receipt photo</b>
                Optional. Up to 6.
              </span>
            </label>
            <input id="photos" name="photos" type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => setPreviews(Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 6))} />
            {previews.length ? (
              <div className="grid grid-cols-4 gap-2">
                {previews.map((f, i) => (
                  <PhotoPreview key={`${i}-${f.name}-${f.lastModified}`} file={f} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="flex-1">
            {pending ? "Saving…" : submitLabel}
          </Button>
          <ButtonLink href={cancelHref} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
