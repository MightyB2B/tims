import Link from "next/link";
import { Art } from "@/components/art";
import { cx, Pill } from "@/components/ui";
import { money, STATUS, TEST } from "@/lib/labels";

export type CardData = {
  tag: string;
  name: string;
  status: string;
  testResult: string;
  costCents: number;
  quantity: number;
  coverPhotoId: string | null;
  art: string | null;
  locationName?: string | null;
  partNumber?: string | null;
};

/** The photo-first tile used everywhere items are shown as a gallery. */
export function ItemCard({ it, accent, badge }: { it: CardData; accent?: string; badge?: string }) {
  const st = STATUS[it.status];
  return (
    <Link
      href={`/items/${it.tag}`}
      className="group relative overflow-hidden rounded-2xl border border-line bg-win transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-16px_rgba(0,0,0,.45)]"
    >
      <div className={cx("studio grid aspect-[4/3] place-items-center overflow-hidden", accent && "border-t-[3px]")} style={accent ? { borderTopColor: accent } : undefined}>
        {it.coverPhotoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/photos/${it.coverPhotoId}?s=t`} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <Art kind={it.art} className="art-shadow w-[62%]" />
        )}
      </div>
      <div className="grid gap-1 px-3 pb-3 pt-2.5 text-[13px] leading-snug">
        <b className="truncate font-medium">{it.name}</b>
        <span className="flex items-center justify-between gap-2 text-[12px] text-mute">
          <span className="truncate font-mono">{it.tag}</span>
          <span className="tabular-nums">{money(it.costCents)}</span>
        </span>
        <span className="flex flex-wrap gap-1 pt-0.5">
          {st ? <Pill tone={st.tone}>{st.label}</Pill> : null}
          {it.testResult !== "untested" && TEST[it.testResult] ? <Pill tone={TEST[it.testResult].tone}>{TEST[it.testResult].label}</Pill> : null}
        </span>
      </div>
      {badge || it.quantity > 1 ? (
        <span className="absolute right-2 top-2 rounded-full border border-line bg-win px-2 py-0.5 text-[11.5px]">{badge ?? `×${it.quantity}`}</span>
      ) : null}
    </Link>
  );
}

export function ItemGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">{children}</div>;
}
