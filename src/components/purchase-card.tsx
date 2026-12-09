import Link from "next/link";
import { Truck } from "lucide-react";
import { Art } from "@/components/art";
import { cx, Pill } from "@/components/ui";
import { CARRIER_LABEL, type Carrier } from "@/lib/carriers/detect";
import { MARKETPLACE, money, PO_STATUS, shortDate, SHIP_STATUS } from "@/lib/labels";
import type { PurchaseCard as Data } from "@/lib/purchasing";

/** Photo-first tile for a purchase order: what's in it, what it cost, and where the parcel is. */
export function PurchaseCard({ c, compact }: { c: Data; compact?: boolean }) {
  const st = PO_STATUS[c.po.status];
  const ship = c.shipment ? SHIP_STATUS[c.shipment.status] : null;
  return (
    <Link
      href={`/purchases/${c.po.number}`}
      className="group block overflow-hidden rounded-2xl border border-line bg-win transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-16px_rgba(0,0,0,.45)]"
    >
      <div className={cx("studio relative grid place-items-center overflow-hidden", compact ? "aspect-[16/9]" : "aspect-[4/3]")}>
        {c.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/photos/${c.photo}?s=t`} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <Art kind={c.art} className="art-shadow w-[52%]" />
        )}
        {c.units > 1 ? <span className="absolute right-2 top-2 rounded-full border border-line bg-win px-2 py-0.5 text-[11.5px]">×{c.units}</span> : null}
      </div>
      <div className="grid gap-1 px-3 pb-3 pt-2.5 text-[13px] leading-snug">
        <b className="truncate font-medium">
          {c.title}
          {c.more ? <span className="font-normal text-mute"> +{c.more} more</span> : null}
        </b>
        <span className="flex items-center justify-between gap-2 text-[12px] text-mute">
          <span className="truncate">
            <span className="font-mono">{c.po.number}</span> · {MARKETPLACE[c.po.marketplace]}
            {c.po.seller ? ` · ${c.po.seller}` : ""}
          </span>
          <span className="tabular-nums">{money(c.totalCents)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-1 pt-0.5">
          {st ? <Pill tone={st.tone}>{st.label}</Pill> : null}
          {ship && c.po.status !== "received" && c.po.status !== "cancelled" ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-mute">
              <Truck className="size-3.5" aria-hidden />
              {CARRIER_LABEL[c.shipment!.carrier as Carrier]} · {ship.label}
              {c.shipment!.eta && c.shipment!.status !== "delivered" ? `, due ${shortDate(c.shipment!.eta)}` : ""}
              {c.shipments > 1 ? ` (+${c.shipments - 1})` : ""}
            </span>
          ) : null}
          {c.po.status === "partial" ? <span className="text-[12px] text-mute">{c.received} of {c.units} in</span> : null}
        </span>
      </div>
    </Link>
  );
}
