import Link from "next/link";
import { Art } from "@/components/art";
import { cx } from "@/components/ui";

export type ShelfBox = {
  code: string;
  name: string;
  count: number;
  thumbs: { photo: string | null; art: string | null }[];
  highlight?: boolean;
};

/** Draws child locations as the physical unit stands: rows of boxes with a shelf board under each row. */
export function Shelf({ boxes, columns }: { boxes: ShelfBox[]; columns: number }) {
  const cols = Math.min(Math.max(columns, 1), 8);
  const rows: ShelfBox[][] = [];
  for (let i = 0; i < boxes.length; i += cols) rows.push(boxes.slice(i, i + cols));
  return (
    <div className="grid gap-4">
      {rows.map((row, r) => (
        <div key={r} className="grid gap-2.5 border-b-[6px] border-line pb-2.5" style={{ gridTemplateColumns: `repeat(${Math.min(cols, 4)}, minmax(0,1fr))` }}>
          {row.map((b) => (
            <Link
              key={b.code}
              href={`/locations/${b.code}`}
              className={cx("flex min-h-28 flex-col gap-2 rounded-xl border bg-win p-2.5 transition hover:-translate-y-0.5", b.highlight ? "border-acc ring-2 ring-acc" : "border-line")}
            >
              <span className="flex items-baseline justify-between gap-2 text-[12.5px] text-mute">
                <b className="truncate font-medium text-ink">{b.name}</b>
                <span className="tabular-nums">{b.count}</span>
              </span>
              {b.count ? (
                <span className="flex flex-wrap gap-1">
                  {b.thumbs.slice(0, 6).map((t, i) => (
                    <span key={i} className="studio grid h-9 w-12 place-items-center overflow-hidden rounded-md">
                      {t.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/photos/${t.photo}?s=t`} alt="" className="size-full object-cover" />
                      ) : (
                        <Art kind={t.art} className="w-10" />
                      )}
                    </span>
                  ))}
                  {b.count > 6 ? <span className="self-center text-[12px] text-mute">+{b.count - 6}</span> : null}
                </span>
              ) : (
                <span className="mt-auto text-[12px] text-mute">Empty</span>
              )}
              <span className="mt-auto font-mono text-[11px] text-mute">{b.code}</span>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}
