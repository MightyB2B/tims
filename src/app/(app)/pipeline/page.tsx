import { sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { item } from "@/db/schema";
import { ButtonLink, PageHead } from "@/components/ui";
import { listItems } from "@/lib/inventory";
import { listPurchases } from "@/lib/purchasing";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { ITEM_LANES } from "@/lib/pipeline";
import { PurchaseCard } from "@/components/purchase-card";
import { money } from "@/lib/labels";
import { Board, type BoardItem } from "./board";

export const metadata = { title: "Pipeline" };

const PER_LANE = 60;

export default async function PipelinePage() {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");

  const [ordered, transit, ready, ...itemLanes] = await Promise.all([
    listPurchases({ statuses: ["ordered"], limit: PER_LANE }),
    listPurchases({ statuses: ["in_transit"], limit: PER_LANE }),
    listPurchases({ statuses: ["ready", "partial"], limit: PER_LANE }),
    ...ITEM_LANES.map((status) => listItems({ status, limit: PER_LANE })),
  ]);
  // Full counts and values, not just the cards shown.
  const totals = await db
    .select({ status: item.status, n: sql<number>`count(*)`, cents: sql<number>`coalesce(sum(${item.costCents}), 0)` })
    .from(item)
    .groupBy(item.status);
  const total = (s: string) => totals.find((t) => t.status === s) ?? { n: 0, cents: 0 };

  const toBoard = (rows: Awaited<ReturnType<typeof listItems>>): BoardItem[] =>
    rows.map((r) => ({ tag: r.tag, name: r.name, costCents: r.costCents, quantity: r.quantity, coverPhotoId: r.coverPhotoId, art: r.art, testResult: r.testResult, status: r.status }));

  return (
    <>
      <PageHead
        title="Pipeline"
        sub="From order to shelf. Drag an item to change its status."
        actions={
          canEdit ? (
            <ButtonLink href="/purchases/new">
              <Plus className="size-4" aria-hidden /> New purchase
            </ButtonLink>
          ) : null
        }
      />
      <Board
        canEdit={canEdit}
        orderLanes={[
          { key: "ordered", label: "Ordered", cards: ordered },
          { key: "in_transit", label: "In transit", cards: transit },
          { key: "ready", label: "To receive", cards: ready },
        ].map((lane) => (
          <section key={lane.key} aria-label={lane.label} className="flex min-w-[240px] flex-1 basis-0 flex-col rounded-2xl border border-t-[3px] border-line bg-panel/60">
            <header className="px-3 pb-2 pt-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[14px] font-semibold">
                  {lane.label} <span className="font-normal text-mute">{lane.cards.length}</span>
                </h2>
                <span className="text-[12px] tabular-nums text-mute">{money(lane.cards.reduce((s, c) => s + c.totalCents, 0))}</span>
              </div>
              {/* Same height as the value bar on item lanes, so every lane's cards start at the same line. */}
              <div className="mt-1.5 h-1" aria-hidden />
            </header>
            <div className="grid content-start gap-2 px-2 pb-2">
              {lane.cards.length ? lane.cards.map((c) => <PurchaseCard key={c.po.id} c={c} compact />) : <p className="px-1 py-6 text-center text-[13px] text-mute">Nothing here</p>}
            </div>
          </section>
        ))}
        lanes={ITEM_LANES.map((status, i) => ({ status, items: toBoard(itemLanes[i]), count: Number(total(status).n), cents: Number(total(status).cents) }))}
        perLane={PER_LANE}
      />
    </>
  );
}
