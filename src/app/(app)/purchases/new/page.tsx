import { PageHead } from "@/components/ui";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { device, repairTicket } from "@/db/schema";
import { listCategories, TICKET_RE } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { savePurchaseAction } from "../actions";
import { PurchaseForm } from "../purchase-form";

export const metadata = { title: "New purchase" };

export default async function NewPurchasePage({ searchParams }: PageProps<"/purchases/new">) {
  await requireUser("editor");
  const sp = await searchParams;
  const code = typeof sp.ticket === "string" ? sp.ticket.toUpperCase() : "";
  // Ordering a part from a repair ticket: start with one Repair part line linked to it.
  const ticket = TICKET_RE.test(code)
    ? await db.select({ code: repairTicket.code, brand: device.brand, model: device.model }).from(repairTicket).innerJoin(device, eq(repairTicket.deviceId, device.id)).where(eq(repairTicket.code, code)).get()
    : undefined;
  const cats = await listCategories();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHead
        title="New purchase"
        sub={ticket ? `A part for repair ${ticket.code}. When it arrives it's set aside for that repair, and the ticket shows "Part arrived".` : "Log it when you buy. Each line becomes an item when the parcel arrives."}
      />
      <PurchaseForm
        action={savePurchaseAction.bind(null, null)}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        initial={{ marketplace: ticket ? "supplier" : "ebay", orderedAt: today }}
        initialLines={ticket ? [{ id: "", description: `Part for ${[ticket.brand, ticket.model].filter(Boolean).join(" ")}`.slice(0, 120), kind: "part", categoryId: "", qty: "1", price: "", ticket: ticket.code }] : []}
        cancelHref={ticket ? `/store/tickets/${ticket.code}` : "/purchases"}
        submitLabel="Save purchase"
      />
    </>
  );
}
