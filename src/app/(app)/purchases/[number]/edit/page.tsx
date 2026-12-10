import { notFound } from "next/navigation";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { repairTicket } from "@/db/schema";
import { PageHead } from "@/components/ui";
import { listCategories } from "@/lib/inventory";
import { getPurchase } from "@/lib/purchasing";
import { requireUser } from "@/lib/session";
import { savePurchaseAction } from "../../actions";
import { PurchaseForm } from "../../purchase-form";

export async function generateMetadata({ params }: PageProps<"/purchases/[number]/edit">) {
  return { title: `Edit ${(await params).number.toUpperCase()}` };
}

const cents = (c: number) => (c ? (c / 100).toFixed(2) : "");

export default async function EditPurchasePage({ params }: PageProps<"/purchases/[number]/edit">) {
  await requireUser("editor");
  const number = (await params).number.toUpperCase();
  const p = await getPurchase(number);
  if (!p) notFound();
  const cats = await listCategories();
  const { po } = p;
  const ids = [...new Set(p.lines.map((l) => l.line.ticketId).filter((x): x is number => x !== null))];
  const ticketCodes = new Map((ids.length ? await db.select({ id: repairTicket.id, code: repairTicket.code }).from(repairTicket).where(inArray(repairTicket.id, ids)) : []).map((t) => [t.id, t.code]));
  return (
    <>
      <PageHead title={`Edit ${po.number}`} />
      <PurchaseForm
        action={savePurchaseAction.bind(null, po.number)}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        initial={{
          marketplace: po.marketplace,
          seller: po.seller ?? "",
          orderRef: po.orderRef ?? "",
          url: po.url ?? "",
          orderedAt: po.orderedAt.toISOString().slice(0, 10),
          shipping: cents(po.shippingCents),
          fees: cents(po.feesCents),
          tax: cents(po.taxCents),
          notes: po.notes ?? "",
          tracking: p.shipments.map((s) => s.trackingNumber).join("\n"),
        }}
        initialLines={p.lines.map(({ line }) => ({
          id: String(line.id),
          description: line.description,
          kind: line.kind,
          categoryId: line.categoryId ? String(line.categoryId) : "",
          qty: String(line.qty),
          price: cents(line.unitPriceCents),
          receivedQty: line.receivedQty,
          ticket: line.ticketId ? (ticketCodes.get(line.ticketId) ?? "") : "",
        }))}
        cancelHref={`/purchases/${po.number}`}
        submitLabel="Save changes"
      />
    </>
  );
}
