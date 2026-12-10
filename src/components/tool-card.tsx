import Link from "next/link";
import { Art } from "@/components/art";
import { Pill } from "@/components/ui";
import { money } from "@/lib/labels";

export type ToolCardData = { code: string; name: string; brand: string | null; costCents: number; quantity: number; coverPhotoId: string | null; retiredAt: Date | null };

/** The tool register's tile: the same photo-first card as items, with the tool drawing when there's no photo. */
export function ToolCard({ t, place }: { t: ToolCardData; place?: string | null }) {
  return (
    <Link
      href={`/tools/${t.code}`}
      className="group relative overflow-hidden rounded-2xl border border-line bg-win transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-16px_rgba(0,0,0,.45)]"
    >
      <div className="studio grid aspect-[4/3] place-items-center overflow-hidden">
        {t.coverPhotoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/photos/${t.coverPhotoId}?s=t`} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <Art kind="tool" className="art-shadow w-[62%]" />
        )}
      </div>
      <div className="grid gap-1 px-3 pb-3 pt-2.5 text-[13px] leading-snug">
        <b className="truncate font-medium">{t.name}</b>
        <span className="flex items-center justify-between gap-2 text-[12px] text-mute">
          <span className="truncate font-mono">{t.code}</span>
          <span className="tabular-nums">{money(t.costCents)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-1 pt-0.5 text-[12px] text-mute">
          {t.retiredAt ? <Pill>Retired</Pill> : <span className="truncate">{[t.brand, place].filter(Boolean).join(" · ") || "In use"}</span>}
        </span>
      </div>
      {t.quantity > 1 ? <span className="absolute right-2 top-2 rounded-full border border-line bg-win px-2 py-0.5 text-[11.5px]">×{t.quantity}</span> : null}
    </Link>
  );
}
