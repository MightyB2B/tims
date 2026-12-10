"use client";

import { useActionState, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { PhotoPreview } from "../items/item-form";
import type { ToolFormState } from "./actions";

type Opt = { id: number; label: string };

/** Add or edit a tool. Laid out like the item form: details on the left, photos and saving on the right. */
export function ToolForm({
  action,
  locations,
  initial,
  cancelHref,
  submitLabel,
  withPhotos,
  fromPurchase,
}: {
  action: (prev: ToolFormState, form: FormData) => Promise<ToolFormState>;
  locations: Opt[];
  initial: Record<string, string>;
  cancelHref: string;
  submitLabel: string;
  withPhotos?: boolean;
  fromPurchase?: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  const [previews, setPreviews] = useState<File[]>([]);

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-4">
        {fromPurchase ? (
          <Alert tone="neu">
            Bought on <b className="font-mono">{fromPurchase}</b>. Its cost is the landed cost from that order; change it only to correct it.
          </Alert>
        ) : null}
        <Field label="Name" htmlFor="name">
          <Input id="name" name="name" required maxLength={120} defaultValue={v.name} placeholder="Hakko FX-888D soldering station" autoFocus={!v.name} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand" htmlFor="brand">
            <Input id="brand" name="brand" maxLength={60} defaultValue={v.brand} />
          </Field>
          <Field label="Serial number" htmlFor="serial">
            <Input id="serial" name="serial" maxLength={80} defaultValue={v.serial} className="font-mono" />
          </Field>
          <Field label="Cost" htmlFor="cost" hint="What it cost you, all in.">
            <Input id="cost" name="cost" inputMode="decimal" defaultValue={v.cost} placeholder="0.00" />
          </Field>
          <Field label="Date you got it" htmlFor="acquiredAt">
            <Input id="acquiredAt" name="acquiredAt" type="date" required defaultValue={v.acquiredAt} />
          </Field>
          <Field label="Quantity" htmlFor="quantity">
            <Input id="quantity" name="quantity" type="number" min={1} max={1000} defaultValue={v.quantity ?? "1"} />
          </Field>
          <Field label="Location" htmlFor="locationId">
            <Select id="locationId" name="locationId" defaultValue={v.locationId ?? ""}>
              <option value="">On the bench</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Notes" htmlFor="notes">
          <Textarea id="notes" name="notes" maxLength={4000} defaultValue={v.notes} placeholder="Tips fitted, calibration date, warranty, anything worth remembering." />
        </Field>
      </div>

      <div className="grid content-start gap-4">
        {withPhotos ? (
          <div className="grid gap-2">
            <label htmlFor="photos" className="studio grid min-h-36 cursor-pointer place-items-center rounded-2xl border border-dashed border-line p-4 text-center text-[14px] text-mute hover:text-ink">
              <span className="grid justify-items-center gap-1">
                <ImagePlus className="size-6" aria-hidden />
                <b className="font-medium text-ink">Add photos</b>
                Take them now or choose from your library. Up to 12, 15 MB each.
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
