import Link from "next/link";
import { Art } from "@/components/art";
import { PlaceArt } from "@/components/place-art";
import { cx } from "@/components/ui";

export type ShelfBox = {
  code: string;
  name: string;
  kind: string;
  photo: string | null;
  count: number;
  thumbs: { photo: string | null; art: string | null }[];
  highlight?: boolean;
};

/**
 * Draws the locations inside a place. "rows" draws them as a shelving unit stands: N to a row with a
 * board under each. "loose" is a simple pile of cards, for a room, a bench or a box of boxes.
 */
export function Shelf({ boxes, layout = "rows", columns }: { boxes: ShelfBox[]; layout?: string; columns: number }) {
  if (layout !== "rows") {
    return (
      <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(10.5rem, 1fr))" }}>
        {boxes.map((b) => (
          <BoxCard key={b.code} b={b} />
        ))}
      </div>
    );
  }
  const cols = Math.min(Math.max(columns, 1), 8);
  const rows: ShelfBox[][] = [];
  for (let i = 0; i < boxes.length; i += cols) rows.push(boxes.slice(i, i + cols));
  return (
    <div className="grid gap-4">
      {rows.map((row, r) => (
        // Up to 4 across, and no more than 2 on a phone so names still fit.
        <div
          key={r}
          className="grid grid-cols-[repeat(min(2,var(--cols)),minmax(0,1fr))] gap-2.5 border-b-[6px] border-line pb-2.5 sm:grid-cols-[repeat(var(--cols),minmax(0,1fr))]"
          style={{ "--cols": Math.min(cols, 4) } as React.CSSProperties}
        >
          {row.map((b) => (
            <BoxCard key={b.code} b={b} />
          ))}
        </div>
      ))}
    </div>
  );
}

function BoxCard({ b }: { b: ShelfBox }) {
  return (
    <Link
      href={`/locations/${b.code}`}
      className={cx("flex min-h-28 flex-col gap-2 rounded-xl border bg-win p-2.5 transition hover:-translate-y-0.5", b.highlight ? "border-acc ring-2 ring-acc" : "border-line")}
    >
      <span className="flex items-center gap-2 text-[12.5px] text-mute">
        <span className="studio grid h-7 w-9 flex-none place-items-center overflow-hidden rounded-md">
          {b.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/photos/${b.photo}?s=t`} alt="" className="size-full object-cover" />
          ) : (
            <PlaceArt kind={b.kind} className="w-8" />
          )}
        </span>
        <b className="min-w-0 flex-1 truncate font-medium text-ink">{b.name}</b>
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
  );
}
