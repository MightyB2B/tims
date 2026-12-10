import Link from "next/link";
import { Art } from "@/components/art";
import { cx, Pill } from "@/components/ui";
import { DEVICE_KIND, shortDate, TICKET_STATUS } from "@/lib/labels";

type DeviceLike = { kind: string; brand: string | null; model: string };

export const deviceName = (d: DeviceLike) => [d.brand, d.model].filter(Boolean).join(" ");

/** The device's drawing in the studio square, the same as an item without a photo. */
export function DeviceThumb({ d, className }: { d: DeviceLike; className?: string }) {
  return (
    <span className={cx("studio grid flex-none place-items-center overflow-hidden rounded-lg", className ?? "size-14")}>
      <Art kind={DEVICE_KIND[d.kind]?.art ?? "box"} className="w-[70%]" />
    </span>
  );
}

export function TicketPill({ status }: { status: string }) {
  const s = TICKET_STATUS[status];
  return <Pill tone={s?.tone}>{s?.label ?? status}</Pill>;
}

const DAY = 86_400_000;
export const daysIn = (from: Date, to: Date = new Date()) => Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY));
export const isOverdue = (promisedAt: Date | null, status: string) => !!promisedAt && promisedAt.getTime() < Date.now() && !["ready", "collected", "unrepairable", "cancelled"].includes(status);

/** A ticket on the Storefront board: device, customer, days in the shop, promised date. */
export function TicketCard({
  t,
}: {
  t: { code: string; status: string; createdAt: Date; promisedAt: Date | null; customerName: string; device: DeviceLike; partArrived: boolean };
}) {
  const days = daysIn(t.createdAt);
  return (
    <Link href={`/store/tickets/${t.code}`} className="flex items-center gap-2.5 overflow-hidden rounded-xl border border-line bg-win p-2 hover:shadow-[0_8px_20px_-14px_rgba(0,0,0,.45)]">
      <DeviceThumb d={t.device} />
      <span className="grid min-w-0 gap-0.5 text-[13px] leading-snug">
        <b className="truncate font-medium">{deviceName(t.device)}</b>
        <span className="truncate text-[12px] text-mute">
          <span className="font-mono">{t.code}</span> · {t.customerName}
        </span>
        <span className="flex flex-wrap items-center gap-1 text-[12px] text-mute">
          <span>{days === 0 ? "In today" : `${days} day${days === 1 ? "" : "s"} in`}</span>
          {t.partArrived ? <Pill tone="ok">Part arrived</Pill> : null}
          {isOverdue(t.promisedAt, t.status) ? <Pill tone="tst">Due {shortDate(t.promisedAt!)}</Pill> : t.promisedAt ? <span>· due {shortDate(t.promisedAt)}</span> : null}
        </span>
      </span>
    </Link>
  );
}
