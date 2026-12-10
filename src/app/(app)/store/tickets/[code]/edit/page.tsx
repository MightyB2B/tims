import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { getTicket } from "@/lib/storefront";
import { deviceName } from "../../../bits";
import { updateTicketAction } from "../../actions";
import { TicketEditForm } from "../../edit-form";

export const metadata = { title: "Edit repair" };

const cents = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));
const ymd = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");

export default async function EditTicketPage({ params }: PageProps<"/store/tickets/[code]/edit">) {
  await requireUser("editor");
  const code = (await params).code.toUpperCase();
  const found = await getTicket(code);
  if (!found) notFound();
  const t = found.ticket;
  return (
    <>
      <PageHead title={`Edit ${t.code}`} sub={`${deviceName(found.device)} for ${found.customer.name}`} />
      <TicketEditForm
        action={updateTicketAction.bind(null, t.code)}
        initial={{ issue: t.issue, resolution: t.resolution ?? "", condition: t.condition ?? "", accessories: t.accessories ?? "", labour: cents(t.labourCents || null), estimate: cents(t.estimateCents), promisedAt: ymd(t.promisedAt), warrantyDays: String(t.warrantyDays) }}
        cancelHref={`/store/tickets/${t.code}`}
      />
    </>
  );
}
