import Link from "next/link";
import { eq, inArray, notInArray, sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { category, item } from "@/db/schema";
import { recentFailedSignins } from "@/lib/audit";
import { Art } from "@/components/art";
import { ItemCard, ItemGrid } from "@/components/item-card";
import { Alert, ButtonLink, Card, Empty, PageHead } from "@/components/ui";
import { listItems } from "@/lib/inventory";
import { money, PART_COLORS } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Home" };

const GONE = ["sold", "scrapped", "parted_out"] as const;

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;

  const [byCat, bench, recent, failed] = await Promise.all([
    db
      .select({ name: category.name, art: category.art, n: sql<number>`count(*)`, cents: sql<number>`coalesce(sum(${item.costCents}), 0)` })
      .from(item)
      .leftJoin(category, eq(item.categoryId, category.id))
      .where(notInArray(item.status, [...GONE]))
      .groupBy(category.id)
      .orderBy(sql`coalesce(sum(${item.costCents}), 0) desc`),
    db.select({ tag: item.tag, coverPhotoId: item.coverPhotoId, art: category.art, name: item.name }).from(item).leftJoin(category, eq(item.categoryId, category.id)).where(inArray(item.status, ["received", "testing"])).limit(8),
    listItems({ limit: 8 }),
    user.role === "owner" ? recentFailedSignins(24) : 0,
  ]);
  const totalN = byCat.reduce((s, c) => s + Number(c.n), 0);
  const totalCents = byCat.reduce((s, c) => s + Number(c.cents), 0);
  const maxCents = Math.max(1, ...byCat.map((c) => Number(c.cents)));
  const canEdit = hasRole(user.role, "editor");

  return (
    <>
      <PageHead
        title={`Hi, ${user.username}`}
        sub={totalN ? `${totalN} items on hand · ${money(totalCents)} at cost` : "Your inventory is empty. Add something from the shelf to get going."}
        actions={
          canEdit ? (
            <>
              <ButtonLink href="/items/new">
                <Plus className="size-4" aria-hidden /> New item
              </ButtonLink>
              <ButtonLink href="/locations" variant="secondary">
                Locations
              </ButtonLink>
            </>
          ) : null
        }
      />
      {sp.denied ? <div className="mb-4"><Alert>Your role can&apos;t open that page.</Alert></div> : null}
      {failed > 0 ? (
        <div className="mb-4">
          <Alert tone="tst">
            {failed} failed sign-in{failed > 1 ? "s" : ""} in the last 24 hours.{" "}
            <Link href="/settings/audit" className="font-medium underline">
              See the audit log
            </Link>
          </Alert>
        </div>
      ) : null}

      {totalN === 0 && recent.length === 0 ? (
        <Empty art={<Art kind="console" className="art-shadow w-32" />} title="Nothing here yet">
          Add your first item, or set up your rooms and shelves under Locations.
        </Empty>
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card title="On the bench" aside={bench.length ? `${bench.length} waiting to test` : "all clear"}>
              {bench.length ? (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex">
                    {bench.map((b, i) => (
                      <Link key={b.tag} href={`/items/${b.tag}`} title={b.name} className="studio grid size-12 place-items-center overflow-hidden rounded-full border-2 border-win shadow-[0_0_0_1px_var(--line)]" style={{ marginLeft: i ? -10 : 0 }}>
                        {b.coverPhotoId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/photos/${b.coverPhotoId}?s=t`} alt="" className="size-full object-cover" />
                        ) : (
                          <Art kind={b.art} className="w-9" />
                        )}
                      </Link>
                    ))}
                  </div>
                  <Link href="/items?status=received" className="ml-auto text-[14px] font-medium text-acc">
                    See them →
                  </Link>
                </div>
              ) : (
                <p className="text-[14px] text-mute">Nothing received is waiting for a test.</p>
              )}
            </Card>
            <Card title="Value by category" aside="at cost">
              <div className="grid gap-2.5">
                {byCat.slice(0, 6).map((c, i) => (
                  <div key={c.name ?? "none"} className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 text-[13.5px]">
                    <span className="truncate text-mute">{c.name ?? "Uncategorised"}</span>
                    <i className="block h-3 rounded-full bg-panel">
                      <i className="block h-3 rounded-full" style={{ width: `${(Number(c.cents) / maxCents) * 100}%`, background: PART_COLORS[i % PART_COLORS.length] }} />
                    </i>
                    <b className="min-w-[4.5em] text-right font-medium tabular-nums">{money(Number(c.cents))}</b>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <Card title="Recently changed">
            <ItemGrid>
              {recent.map((it) => (
                <ItemCard key={it.id} it={it} />
              ))}
            </ItemGrid>
          </Card>
        </div>
      )}
    </>
  );
}
