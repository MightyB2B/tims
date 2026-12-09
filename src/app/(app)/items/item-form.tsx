"use client";

import { useActionState, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { STATUS, TEST } from "@/lib/labels";
import type { ItemFormState } from "./actions";

type Opt = { id: number; label: string };

export function ItemForm({
  action,
  categories,
  locations,
  initial,
  parent,
  cancelHref,
  submitLabel,
  withPhotos,
}: {
  action: (prev: ItemFormState, form: FormData) => Promise<ItemFormState>;
  categories: Opt[];
  locations: Opt[];
  initial: Record<string, string>;
  parent?: { tag: string; name: string } | null;
  cancelHref: string;
  submitLabel: string;
  withPhotos?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  const [previews, setPreviews] = useState<string[]>([]);

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      {parent ? <input type="hidden" name="parentTag" value={parent.tag} /> : null}
      <div className="grid content-start gap-4">
        {parent ? (
          <Alert tone="neu">
            Pulled from <b>{parent.name}</b> <span className="font-mono">({parent.tag})</span>
          </Alert>
        ) : null}
        <Field label="Name" htmlFor="name">
          <Input id="name" name="name" required maxLength={120} defaultValue={v.name} placeholder="Nintendo Wii, motherboard, NAND flash IC…" autoFocus={!v.name} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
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
          <Field label="Location" htmlFor="locationId">
            <Select id="locationId" name="locationId" defaultValue={v.locationId ?? ""}>
              <option value="">Not stored yet</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Brand" htmlFor="brand">
            <Input id="brand" name="brand" maxLength={60} defaultValue={v.brand} />
          </Field>
          <Field label="Model" htmlFor="model">
            <Input id="model" name="model" maxLength={60} defaultValue={v.model} placeholder="RVL-001" />
          </Field>
          <Field label="Part number or marking" htmlFor="partNumber" hint="For ICs and boards.">
            <Input id="partNumber" name="partNumber" maxLength={60} defaultValue={v.partNumber} className="font-mono" />
          </Field>
          <Field label="Serial number" htmlFor="serial">
            <Input id="serial" name="serial" maxLength={80} defaultValue={v.serial} className="font-mono" />
          </Field>
        </div>
        <Field label="Notes" htmlFor="notes">
          <Textarea id="notes" name="notes" maxLength={4000} defaultValue={v.notes} placeholder="Condition, what's missing, what you tried…" />
        </Field>
      </div>

      <div className="grid content-start gap-4">
        <div className="grid gap-4 rounded-2xl border border-line p-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field label="Status" htmlFor="status">
              <Select id="status" name="status" defaultValue={v.status ?? "in_stock"}>
                {Object.entries(STATUS).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Test result" htmlFor="testResult">
              <Select id="testResult" name="testResult" defaultValue={v.testResult ?? "untested"}>
                {Object.entries(TEST).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cost basis (USD)" htmlFor="cost" hint={parent ? "Your share of the parent's cost." : "What you paid, with shipping."}>
              <Input id="cost" name="cost" inputMode="decimal" maxLength={12} defaultValue={v.cost ?? ""} placeholder="0.00" />
            </Field>
            <Field label="Quantity" htmlFor="quantity">
              <Input id="quantity" name="quantity" type="number" min={1} max={100000} defaultValue={v.quantity ?? "1"} />
            </Field>
            <Field label="Cosmetic grade" htmlFor="grade">
              <Select id="grade" name="grade" defaultValue={v.grade ?? ""}>
                <option value="">Not graded</option>
                {["A", "B", "C", "D"].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </Select>
            </Field>
          </div>
        </div>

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
              onChange={(e) => {
                previews.forEach((u) => URL.revokeObjectURL(u));
                // Local previews only: image files, shown through browser-made blob: URLs (never strings from the file).
                const images = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
                setPreviews(images.slice(0, 12).map((f) => URL.createObjectURL(f)));
              }}
            />
            {previews.length ? (
              <div className="grid grid-cols-4 gap-2">
                {previews.map((u) =>
                  u.startsWith("blob:") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={u} src={u} alt="" className="aspect-square rounded-lg object-cover" />
                  ) : null,
                )}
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
