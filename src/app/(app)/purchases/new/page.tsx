import { PageHead } from "@/components/ui";
import { listCategories } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { savePurchaseAction } from "../actions";
import { PurchaseForm } from "../purchase-form";

export const metadata = { title: "New purchase" };

export default async function NewPurchasePage() {
  await requireUser("editor");
  const cats = await listCategories();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHead title="New purchase" sub="Log it when you buy. Each line becomes an item when the parcel arrives." />
      <PurchaseForm
        action={savePurchaseAction.bind(null, null)}
        categories={cats.map((c) => ({ id: c.id, label: c.name }))}
        initial={{ marketplace: "ebay", orderedAt: today }}
        initialLines={[]}
        cancelHref="/purchases"
        submitLabel="Save purchase"
      />
    </>
  );
}
