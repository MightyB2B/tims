import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { customer, device, item, location, repairTicket, tool } from "@/db/schema";
import { Qr } from "@/components/qr";
import { ButtonLink, Empty, PageHead } from "@/components/ui";
import { env } from "@/lib/env";
import { LOC_RE, TAG_RE, TICKET_RE, TOOL_RE } from "@/lib/inventory";
import { LOCATION_KIND_LABEL } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { PrintButton } from "./print-button";

export const metadata = { title: "Print labels" };

function list(v: string | string[] | undefined, re: RegExp) {
  const arr = (Array.isArray(v) ? v : v ? v.split(",") : []).map((s) => s.trim().toUpperCase());
  return [...new Set(arr.filter((s) => re.test(s)))].slice(0, 200);
}

export default async function PrintLabelsPage({ searchParams }: PageProps<"/labels/print">) {
  await requireUser();
  const sp = await searchParams;
  const tags = list(sp.items, TAG_RE);
  const codes = list(sp.locations, LOC_RE);
  const toolCodes = list(sp.tools, TOOL_RE);
  const ticketCodes = list(sp.tickets, TICKET_RE);
  const [items, locs, tools, tickets] = await Promise.all([
    tags.length ? db.select({ code: item.tag, name: item.name, sub: item.partNumber }).from(item).where(inArray(item.tag, tags)) : [],
    codes.length ? db.select({ code: location.code, name: location.name, sub: location.kind }).from(location).where(inArray(location.code, codes)) : [],
    toolCodes.length ? db.select({ code: tool.code, name: tool.name, sub: tool.serial }).from(tool).where(inArray(tool.code, toolCodes)) : [],
    // A device tag: which device, and whose. No contact details.
    ticketCodes.length
      ? db
          .select({ code: repairTicket.code, name: sql<string>`trim(coalesce(${device.brand}, '') || ' ' || ${device.model})`, sub: customer.name })
          .from(repairTicket)
          .innerJoin(device, eq(repairTicket.deviceId, device.id))
          .innerJoin(customer, eq(repairTicket.customerId, customer.id))
          .where(inArray(repairTicket.code, ticketCodes))
      : [],
  ]);
  const labels = [...locs.map((l) => ({ ...l, sub: LOCATION_KIND_LABEL[l.sub] ?? l.sub })), ...items, ...tools, ...tickets];

  return (
    <>
      <div className="no-print">
        <PageHead title="Print labels" sub={`${labels.length} label${labels.length === 1 ? "" : "s"} · sized 62 × 29 mm, for Brother QL tape or cut from a sheet.`} actions={<><PrintButton /><ButtonLink href="/labels" variant="secondary">Back</ButtonLink></>} />
      </div>
      {labels.length === 0 ? (
        <Empty title="Nothing selected">Go back and tick the items or locations to label.</Empty>
      ) : (
        <div className="flex flex-wrap gap-[3mm]">
          {labels.map((l) => (
            <div key={l.code} className="flex h-[29mm] w-[62mm] items-center gap-[2.5mm] overflow-hidden rounded-[1.5mm] border border-line bg-white p-[2mm] text-black [break-inside:avoid]">
              <Qr value={`${env.baseURL}/s/${l.code}`} size={96} className="h-[25mm] w-[25mm] flex-none" />
              <div className="min-w-0 leading-tight">
                <div className="font-mono text-[13pt] font-semibold">{l.code}</div>
                <div className="line-clamp-2 text-[9pt]">{l.name}</div>
                {l.sub ? <div className="truncate font-mono text-[7.5pt] text-neutral-600">{l.sub}</div> : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
