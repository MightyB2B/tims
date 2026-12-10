import { notFound } from "next/navigation";
import { Mail, MapPin, Phone } from "lucide-react";
import { Art } from "@/components/art";
import { Card, cx, Pill } from "@/components/ui";
import { DEVICE_KIND, money, TICKET_STATUS } from "@/lib/labels";
import { getCurrentUser } from "@/lib/session";
import { publicStatus } from "@/lib/status-link";
import { PART_STAGE, publicJourney, STATUS_NOTE } from "@/lib/status-link-rules";

export const metadata = { title: "Repair status", referrer: "no-referrer" as const };

const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const date = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1.5 text-[14px] last:border-0">
      <span className="text-mute">{k}</span>
      <span className="text-right tabular-nums">{v}</span>
    </div>
  );
}

/**
 * The customer's view of their repair, opened from the QR code on their receipt. No sign-in: the long
 * random link is the key. Read only, and it shows only what the customer already knows or needs.
 */
export default async function RepairStatusPage({ params }: PageProps<"/r/[token]">) {
  const s = await publicStatus((await params).token);
  if (!s) notFound();
  const staff = await getCurrentUser();
  const st = TICKET_STATUS[s.status];
  const { steps, at } = publicJourney(s.status);
  const closedBad = s.status === "unrepairable" || s.status === "cancelled";
  const kind = DEVICE_KIND[s.device.kind];
  const warrantyEnds = s.status === "collected" && s.closedAt && s.warrantyDays > 0 ? new Date(s.closedAt.getTime() + s.warrantyDays * 86400_000) : null;
  const charged = s.money.chargeCents > 0;

  return (
    <main className="mx-auto grid w-full max-w-xl gap-4 px-4 pb-16 pt-6">
      <header className="flex items-center gap-2 text-[14px]">
        <span className="size-2.5 rounded-[3px] bg-acc" aria-hidden />
        <b>{s.shop.name}</b>
        {staff ? (
          <a href={`/store/tickets/${s.code}`} className="ml-auto text-[13px] text-mute hover:text-ink">
            Open in TIMS
          </a>
        ) : null}
      </header>

      <div className="flex items-center gap-4">
        <span className="studio grid size-20 flex-none place-items-center overflow-hidden rounded-2xl border border-line">
          <Art kind={kind?.art ?? "box"} className="art-shadow w-[72%]" />
        </span>
        <div className="grid min-w-0 gap-1">
          <p className="text-[13px] text-mute">{s.name ? `Hi ${s.name}, here's your repair` : "Your repair"}</p>
          <h1 className="text-[24px] font-bold leading-tight tracking-tight">{[s.device.brand, s.device.model].filter(Boolean).join(" ")}</h1>
          <p className="font-mono text-[12.5px] text-mute">{s.code}</p>
        </div>
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Pill tone={st?.tone}>{st?.label}</Pill>
        </div>
        <p className="mb-4 text-[15px]">{STATUS_NOTE[s.status]}</p>
        {!closedBad ? (
          <ol className="flex gap-1" aria-label="Repair progress">
            {steps.map((x, i) => (
              <li key={x} className="grid flex-1 gap-1.5">
                <span className={cx("h-1.5 rounded-full", i <= at ? (x === "ready" || x === "collected" ? "bg-acc" : "bg-ink/60") : "bg-line")} />
                <span className={cx("truncate text-[11.5px]", x === s.status ? "font-semibold text-ink" : "text-mute")} aria-current={x === s.status ? "step" : undefined}>
                  {TICKET_STATUS[x]?.label}
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </Card>

      <Card title="Dates">
        <Row k="Checked in" v={date(s.checkedInAt)} />
        {s.promisedAt && !s.readyAt && !s.closedAt ? <Row k="We aim to finish by" v={day(s.promisedAt)} /> : null}
        {s.readyAt ? <Row k="Ready" v={date(s.readyAt)} /> : null}
        {s.closedAt ? <Row k={s.status === "collected" ? "Collected" : "Closed"} v={date(s.closedAt)} /> : null}
        {warrantyEnds ? <Row k="Repair warranty until" v={date(warrantyEnds)} /> : null}
      </Card>

      {s.ordered.length ? (
        <Card title="Parts ordered for your repair">
          <ul className="grid gap-2.5">
            {s.ordered.map((p, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className="studio grid size-11 flex-none place-items-center overflow-hidden rounded-lg">
                  <Art kind={p.art ?? "chip"} className="w-[70%]" />
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5 text-[14px] leading-snug">
                  <b className="truncate font-medium">{p.description}</b>
                  <span className="text-[12.5px] text-mute">
                    Ordered {date(p.orderedAt)}
                    {p.eta ? ` · expected ${day(p.eta)}` : ""}
                  </span>
                </span>
                <Pill tone={p.stage === "arrived" ? "ok" : p.stage === "ordered" ? "neu" : "tr"}>{PART_STAGE[p.stage]}</Pill>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {s.estimateCents !== null || charged ? (
        <Card title="Cost">
          {s.estimateCents !== null ? <Row k="Estimate" v={money(s.estimateCents)} /> : null}
          {s.fitted.length ? <Row k="Parts fitted" v={s.fitted.join(", ")} /> : null}
          {charged ? <Row k="Total" v={money(s.money.chargeCents)} /> : null}
          {s.money.paidCents ? <Row k="Paid" v={money(s.money.paidCents)} /> : null}
          {charged ? <Row k={s.money.balanceCents < 0 ? "In credit" : "Left to pay"} v={<b>{money(Math.abs(s.money.balanceCents))}</b>} /> : null}
        </Card>
      ) : null}

      <Card title="Questions?">
        <div className="grid gap-2 text-[14px]">
          {s.shop.phone ? (
            <a href={`tel:${s.shop.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 hover:underline">
              <Phone className="size-4 text-mute" aria-hidden /> {s.shop.phone}
            </a>
          ) : null}
          {s.shop.email ? (
            <a href={`mailto:${s.shop.email}`} className="flex items-center gap-2 hover:underline">
              <Mail className="size-4 text-mute" aria-hidden /> {s.shop.email}
            </a>
          ) : null}
          {s.shop.address ? (
            <p className="flex items-start gap-2 whitespace-pre-line">
              <MapPin className="mt-0.5 size-4 flex-none text-mute" aria-hidden /> {s.shop.address}
            </p>
          ) : null}
          <p className="text-[12.5px] text-mute">Quote {s.code} when you get in touch. This page updates as we work, so check back any time.</p>
        </div>
      </Card>
    </main>
  );
}
