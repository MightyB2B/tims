import { notFound } from "next/navigation";
import { QrCode } from "lucide-react";
import { Qr } from "@/components/qr";
import { Alert, ButtonLink, PageHead } from "@/components/ui";
import { money, PAYMENT_KIND, shortDate, TICKET_STATUS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { getTicket, redact, shopSettings } from "@/lib/storefront";
import { statusLinkFor } from "@/lib/status-link";
import { hasRole } from "@/lib/roles";
import { PrintButton } from "../../../../labels/print/print-button";
import { deviceName } from "../../../bits";
import { AutoPrint } from "./auto-print";

export const metadata = { title: "Receipt" };

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

const longDate = (d: Date) => d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

/**
 * The customer's copy: 80 mm wide for thermal receipt printers, and clean on Letter paper too.
 * Its QR code opens the customer's read-only status page; staff scanning it are taken to the ticket.
 */
export default async function ReceiptPage({ params, searchParams }: PageProps<"/store/tickets/[code]/receipt">) {
  const user = await requireUser();
  const code = (await params).code.toUpperCase();
  const sp = await searchParams;
  const [found, shop] = await Promise.all([getTicket(code), shopSettings()]);
  if (!found) notFound();
  const { ticket: t, device: d, money: m } = found;
  const c = redact(found.customer, hasRole(user.role, "editor"));
  const deposit = found.payments.filter((p) => p.payment.kind === "deposit").reduce((s, p) => s + p.payment.amountCents, 0);
  const collected = t.status === "collected";

  return (
    <>
      {sp.new ? <AutoPrint /> : null}
      <div className="no-print">
        <PageHead
          title="Receipt"
          sub={`${t.code} · 80 mm wide for receipt printers; prints on Letter paper too.`}
          actions={
            <>
              <PrintButton />
              <ButtonLink href={`/labels/print?tickets=${t.code}`} variant="secondary">
                <QrCode className="size-4" aria-hidden /> Device tag
              </ButtonLink>
              <ButtonLink href={`/store/tickets/${t.code}`} variant="secondary">
                Open ticket
              </ButtonLink>
            </>
          }
        />
        {sp.new ? (
          <div className="mb-4 max-w-xl">
            <Alert tone="ok">Checked in. Hand the customer this receipt, and stick the device tag on the device.</Alert>
          </div>
        ) : null}
      </div>

      <article className="w-[80mm] max-w-full bg-white p-[4mm] font-mono text-[9.5pt] leading-snug text-black shadow-[0_10px_30px_-18px_rgba(0,0,0,.5)] print:shadow-none">
        <header className="mb-[3mm] text-center">
          <div className="text-[12pt] font-bold">{shop["shop.name"]}</div>
          {shop["shop.address"] ? <div className="whitespace-pre-wrap">{shop["shop.address"]}</div> : null}
          {[shop["shop.phone"], shop["shop.email"]].filter(Boolean).length ? <div>{[shop["shop.phone"], shop["shop.email"]].filter(Boolean).join(" · ")}</div> : null}
        </header>
        <div className="border-y border-dashed border-black py-[2mm] text-center">
          <div className="text-[8pt] uppercase">{collected ? "Repair receipt" : "Repair ticket"}</div>
          <div className="text-[16pt] font-bold tracking-wide">{t.code}</div>
          <div>Checked in {longDate(t.createdAt)}</div>
        </div>

        <section className="grid gap-[1mm] py-[2mm]">
          <Row k="Customer" v={c.name} />
          {c.phone ? <Row k="Phone" v={c.phone} /> : null}
          <Row k="Device" v={deviceName(d)} />
          {d.serial ? <Row k="Serial" v={d.serial} /> : null}
          {d.imei ? <Row k="IMEI" v={d.imei} /> : null}
          <Row k="Left with it" v={t.accessories || "Device only"} />
        </section>

        <section className="border-t border-dashed border-black py-[2mm]">
          <div className="font-bold">Problem</div>
          <p className="whitespace-pre-wrap">{t.issue}</p>
          {t.condition ? (
            <>
              <div className="mt-[1.5mm] font-bold">Condition at drop-off</div>
              <p className="whitespace-pre-wrap">{t.condition}</p>
            </>
          ) : null}
          {collected && t.resolution ? (
            <>
              <div className="mt-[1.5mm] font-bold">Work done</div>
              <p className="whitespace-pre-wrap">{t.resolution}</p>
            </>
          ) : null}
        </section>

        <section className="grid gap-[1mm] border-t border-dashed border-black py-[2mm]">
          {collected || m.chargeCents > 0 ? (
            <>
              {t.labourCents ? <Row k="Labour" v={money(t.labourCents)} /> : null}
              {found.parts.map(({ part: p }) => (
                <Row key={p.id} k={p.description} v={money(p.priceCents)} />
              ))}
              <Row k="Total" v={<b>{money(m.chargeCents)}</b>} />
              {found.payments.map(({ payment: p }) => (
                <Row key={p.id} k={`${PAYMENT_KIND[p.kind]} ${shortDate(p.at)}`} v={p.kind === "refund" ? `-${money(p.amountCents)}` : money(p.amountCents)} />
              ))}
              <Row k={m.balanceCents >= 0 ? "Balance due" : "In credit"} v={<b>{money(Math.abs(m.balanceCents))}</b>} />
            </>
          ) : (
            <>
              {t.estimateCents !== null ? <Row k="Estimate" v={money(t.estimateCents)} /> : null}
              <Row k="Deposit paid" v={money(deposit)} />
            </>
          )}
          {t.promisedAt && !collected ? <Row k="Ready by" v={longDate(t.promisedAt)} /> : null}
          <Row k="Status" v={TICKET_STATUS[t.status]?.label} />
          {t.warrantyDays ? <Row k="Warranty" v={`${t.warrantyDays} days${collected && t.closedAt ? `, to ${longDate(new Date(t.closedAt.getTime() + t.warrantyDays * 86_400_000))}` : " from collection"}`} /> : null}
        </section>

        {shop["shop.terms"] ? <p className="border-t border-dashed border-black pt-[2mm] text-[7.5pt] leading-tight">{shop["shop.terms"]}</p> : null}

        <footer className="mt-[3mm] grid justify-items-center gap-[1mm] text-center">
          <Qr value={await statusLinkFor(t)} size={120} className="h-[30mm] w-[30mm]" />
          <div className="text-[8pt] font-bold">Scan to see how your repair is going</div>
          <div className="text-[8pt]">Bring this receipt to collect your device.</div>
        </footer>
      </article>
    </>
  );
}
