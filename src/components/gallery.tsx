"use client";

import { useActionState, useState, useTransition } from "react";
import { ImagePlus, Star, Trash2 } from "lucide-react";
import { Art } from "@/components/art";
import { Alert, cx } from "@/components/ui";
type PhotoState = { error?: string } | undefined;

/**
 * The photo-first gallery on item and tool pages. The page passes its own server actions,
 * already bound to the record, so the gallery never decides whose photos it changes.
 */
export function Gallery({
  photos,
  cover,
  art,
  canEdit,
  onAdd,
  onCover,
  onRemove,
}: {
  photos: string[];
  cover: string | null;
  art: string | null;
  canEdit: boolean;
  onAdd: (prev: PhotoState, form: FormData) => Promise<PhotoState>;
  /** Leave out for records without a cover photo, such as repair tickets. */
  onCover?: (photoId: string) => Promise<void>;
  onRemove: (photoId: string) => Promise<void>;
}) {
  const [current, setCurrent] = useState<string | null>(cover ?? photos[0] ?? null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const [state, upload, uploading] = useActionState(onAdd, undefined);
  const shown = current && photos.includes(current) ? current : (cover ?? photos[0] ?? null);

  return (
    <div className="grid gap-2">
      <div className="studio relative grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/photos/${shown}`} alt="" className="size-full object-contain" />
        ) : (
          <Art kind={art} className="art-shadow w-[70%]" />
        )}
        <span className="absolute bottom-2.5 right-2.5 rounded-full border border-line bg-win px-2.5 py-0.5 text-[12px] text-mute">
          {photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""}` : "No photos yet"}
        </span>
        {canEdit && shown ? (
          <div className="absolute left-2.5 top-2.5 flex gap-1.5">
            {onCover && shown !== cover ? (
              <button type="button" disabled={pending} onClick={() => start(() => onCover(shown))} className="flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-win px-3 text-[12.5px]">
                <Star className="size-3.5" aria-hidden /> Make cover
              </button>
            ) : null}
            {confirm ? (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await onRemove(shown);
                    setConfirm(false);
                    setCurrent(null);
                  })
                }
                className="flex min-h-9 items-center gap-1.5 rounded-full bg-red px-3 text-[12.5px] font-medium text-bg"
              >
                Remove this photo?
              </button>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} aria-label="Remove photo" className="grid size-9 place-items-center rounded-full border border-line bg-win text-mute hover:text-red">
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {photos.slice(0, canEdit ? 9 : 10).map((p) => (
          <button key={p} type="button" onClick={() => (setCurrent(p), setConfirm(false))} className={cx("studio aspect-square overflow-hidden rounded-lg", p === shown && "ring-2 ring-acc")} aria-label="Show photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/photos/${p}?s=t`} alt="" className="size-full object-cover" />
          </button>
        ))}
        {canEdit ? (
          <form action={upload} className="contents">
            <label className={cx("grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed border-line text-mute hover:text-ink", uploading && "opacity-50")}>
              <ImagePlus className="size-5" aria-hidden />
              <span className="sr-only">Add photos</span>
              <input
                type="file"
                name="photos"
                accept="image/*"
                capture="environment"
                multiple
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) e.target.form?.requestSubmit();
                }}
              />
            </label>
          </form>
        ) : null}
      </div>
      {uploading ? <p className="text-[13px] text-mute">Uploading…</p> : null}
      {state?.error ? <Alert>{state.error}</Alert> : null}
    </div>
  );
}
