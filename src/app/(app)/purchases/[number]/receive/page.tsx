import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/ui";
import { listLocations, locationLabel } from "@/lib/inventory";
import { MARKETPLACE } from "@/lib/labels";
import { unitLandedCosts } from "@/lib/landed-cost";
import { getPurchase } from "@/lib/purchasing";
import { requireUser } from "@/lib/session";
import { receiveAction } from "../../actions";
import { ReceiveForm } from "./receive-form";

export async function generateMetadata({ params }: PageProps<"/purchases/[number]/receive">) {
  return { title: `Receive ${(await params).number.toUpperCase()}` };
}

export default async function ReceivePage({ params }: PageProps<"/purchases/[number]/receive">) {
  await requireUser("editor");
  const number = (await params).number.toUpperCase();
  const p = await getPurchase(number);
  if (!p) notFound();
  if (p.po.status === "cancelled" || p.lines.every((l) => l.line.receivedQty >= l.line.qty)) redirect(`/purchases/${number}`);
  const locs = await listLocations();

  return (
    <>
      <PageHead title={`Receive ${p.po.number}`} sub={`${MARKETPLACE[p.po.marketplace]}${p.po.seller ? ` · ${p.po.seller}` : ""}. Tick what's in the box.`} />
      <ReceiveForm
        action={receiveAction.bind(null, p.po.number)}
        lines={p.lines.map(({ line, art }) => ({
          id: line.id,
          description: line.description,
          kind: line.kind,
          art: line.kind === "tool" ? "tool" : art,
          qty: line.qty,
          receivedQty: line.receivedQty,
          unitCosts: unitLandedCosts(line, line.allocatedCents),
        }))}
        locations={locs.map((l) => ({ id: l.id, label: locationLabel(locs, l.id) })).sort((a, b) => a.label.localeCompare(b.label))}
        cancelHref={`/purchases/${p.po.number}`}
      />
    </>
  );
}
