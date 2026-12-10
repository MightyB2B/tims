"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { STATUS, TEST } from "@/lib/labels";
import type { ItemFormState } from "./actions";

type Opt = { id: number; label: string };

const PREVIEW_PX = 240;

/**
 * Local preview of a photo the user picked, before upload. The image is decoded and drawn onto a
 * canvas, so no URL or other string from the file ever reaches the DOM. Files the browser can't
 * decode (HEIC on some browsers) leave an empty tile; the server still accepts and converts them.
 */
export function PhotoPreview({ file }: { file: File }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    createImageBitmap(file)
      .then((bmp) => {
        const ctx = ref.current?.getContext("2d");
        if (cancelled || !ctx) return bmp.close();
        // Cover-crop to a square, like object-fit: cover.
        const side = Math.min(bmp.width, bmp.height);
        ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, PREVIEW_PX, PREVIEW_PX);
        bmp.close();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [file]);
  return (
    <canvas
      ref={ref}
      width={PREVIEW_PX}
      height={PREVIEW_PX}
      aria-hidden
      className="aspect-square w-full rounded-lg bg-line/40"
    />
  );
}

export function ItemForm({
  action,
  categories,
  locations,
  models = [],
  initial,
  parent,
  cancelHref,
  submitLabel,
  withPhotos,
}: {
  action: (prev: ItemFormState, form: FormData) => Promise<ItemFormState>;
  categories: Opt[];
  locations: Opt[];
  models?: Opt[];
  initial: Record<string, string>;
  parent?: { tag: string; name: string } | null;
  cancelHref: string;
  submitLabel: string;
  withPhotos?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  const [previews, setPreviews] = useState<File[]>([]);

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
        {models.length ? (
          <Field label="Linked Model" htmlFor="modelId" hint="Optional. Its checklist and part list are used when testing and parting out.">
            <Select id="modelId" name="modelId" defaultValue={v.modelId ?? ""}>
              <option value="">None</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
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
                const images = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
                setPreviews(images.slice(0, 12));
              }}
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
