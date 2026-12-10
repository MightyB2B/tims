"use client";

import { useActionState, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Alert, Button, ButtonLink, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { PAYMENT_METHOD } from "@/lib/labels";
import { PhotoPreview } from "../../items/item-form";
import { formKey } from "@/components/form-key";
import { createTicketAction } from "./actions";

/** Checking a device in, one card per step. Saving opens the receipt to print. */
export function IntakeForm({ deviceId, warrantyDays, cancelHref }: { deviceId: number; warrantyDays: number; cancelHref: string }) {
  const [state, formAction, pending] = useActionState(createTicketAction, undefined);
  const v = state?.fields ?? {};
  const [previews, setPreviews] = useState<File[]>([]);

  // Remounted after each answer, so selects show the values sent back (a form reset would restore their first value).
  return (
    <form key={formKey(state)} action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <input type="hidden" name="deviceId" value={deviceId} />
      <div className="grid content-start gap-4">
        <Card title="1 · What's wrong">
          <Field label="The problem, in their words" htmlFor="issue">
            <Textarea id="issue" name="issue" required maxLength={2000} defaultValue={v.issue} placeholder="Cracked screen after a drop. Touch still works at the bottom." autoFocus />
          </Field>
        </Card>
        <Card title="2 · Condition when it came in">
          <div className="grid gap-4">
            <Field label="Condition" htmlFor="condition" hint="Scratches, dents, missing screws, water damage: anything you'd want on record.">
              <Textarea id="condition" name="condition" maxLength={2000} defaultValue={v.condition} />
            </Field>
            <div className="grid gap-2">
              <label htmlFor="photos" className="studio grid min-h-28 cursor-pointer place-items-center rounded-2xl border border-dashed border-line p-4 text-center text-[14px] text-mute hover:text-ink">
                <span className="grid justify-items-center gap-1">
                  <ImagePlus className="size-6" aria-hidden />
                  <b className="font-medium text-ink">Intake photos</b>
                  Front, back and any damage. Up to 12.
                </span>
              </label>
              <input
                id="photos"
                name="photos"
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="sr-only"
                onChange={(e) => setPreviews(Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 12))}
              />
              {previews.length ? (
                <div className="grid grid-cols-4 gap-2">
                  {previews.map((f, i) => (
                    <PhotoPreview key={`${i}-${f.name}-${f.lastModified}`} file={f} />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </Card>
        <Card title="3 · What they left with it">
          <div className="grid gap-4">
            <Field label="Accessories" htmlFor="accessories" hint="Leave blank if it's just the device.">
              <Input id="accessories" name="accessories" maxLength={300} defaultValue={v.accessories} placeholder="Case, charger, SIM card" />
            </Field>
            <label className="flex items-start gap-2.5 text-[14px]">
              <input type="checkbox" name="customerUnlocks" defaultChecked={state?.fields ? v.customerUnlocks === "on" : true} className="mt-0.5 size-4 accent-[var(--acc)]" />
              <span>
                They&apos;ll unlock it when we need to test it
                <span className="block text-[12.5px] text-mute">TIMS never stores passcodes. Ask them to unlock it in person, or to remove the passcode before drop-off.</span>
              </span>
            </label>
          </div>
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card title="4 · Price and timing">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field label="Estimate" htmlFor="estimate" hint="What you've quoted. Optional.">
              <Input id="estimate" name="estimate" inputMode="decimal" defaultValue={v.estimate} placeholder="0.00" />
            </Field>
            <Field label="Promised by" htmlFor="promisedAt">
              <Input id="promisedAt" name="promisedAt" type="date" defaultValue={v.promisedAt} />
            </Field>
            <Field label="Deposit taken" htmlFor="deposit">
              <Input id="deposit" name="deposit" inputMode="decimal" defaultValue={v.deposit} placeholder="0.00" />
            </Field>
            <Field label="Paid by" htmlFor="method">
              <Select id="method" name="method" defaultValue={v.method ?? "card"}>
                {Object.entries(PAYMENT_METHOD).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Warranty (days)" htmlFor="warrantyDays">
              <Input id="warrantyDays" name="warrantyDays" type="number" min={0} max={3650} defaultValue={v.warrantyDays ?? String(warrantyDays)} />
            </Field>
          </div>
        </Card>
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="flex-1">
            {pending ? "Checking in…" : "Check in and print receipt"}
          </Button>
          <ButtonLink href={cancelHref} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
