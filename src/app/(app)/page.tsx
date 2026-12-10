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
import { listedItems, recentSales, salesSince, statusCounts } from "@/lib/sales";
import { MARKETPLACE, money, PART_COLORS, shortDate } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Home" };

const GONE = ["sold", "scrapped", "parted_out", "used"] as const;

/** The pipeline strip: where things are, left to right, in their status colours. */
const FLOW = [
  { key: "ordered", label: "Ordered", c: "bg-blu", href: "/pipeline" },
  { key: "in_transit", label: "In transit", c: "bg-blu/60", href: "/pipeline" },
  { key: "received", label: "Received", c: "bg-mute/50", href: "/testing" },
  { key: "testing", label: "Testing", c: "bg-amb", href: "/testing" },
  { key: "in_stock", label: "In stock", c: "bg-acc", href: "/items?status=in_stock" },
  { key: "for_parts", label: "For parts", c: "bg-red", href: "/items?status=for_parts" },
  { key: "listed", label: "Listed", c: "bg-blu/80", href: "/items?status=listed" },
] as const;

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;

  const since = monthStart();
  const [byCat, bench, recent, failed, counts, month, sales, listed] = await Promise.all([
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
    statusCounts(),
    salesSince(since),
    recentSales(6),
    listedItems(6),
  ]);
  const flow = FLOW.map((f) => ({ ...f, n: counts.get(f.key)?.n ?? 0, cents: counts.get(f.key)?.cents ?? 0 }));
  const flowN = flow.reduce((s, f) => s + f.n, 0);
  const stockCents = ["in_stock", "for_parts", "listed", "received", "testing"].reduce((s, k) => s + (counts.get(k)?.cents ?? 0), 0);
  const listedCents = counts.get("listed")?.cents ?? 0;
  const monthName = since.toLocaleString("en-US", { month: "long" });
  // Profit ring: how much of this month's takings is profit.
  const ring = month.revenueCents > 0 ? Math.max(0, Math.min(1, month.profitCents / month.revenueCents)) : 0;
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
          {flowN ? (
            <Card title="Pipeline" aside={`${flowN} moving`}>
              <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-panel" role="img" aria-label={flow.filter((f) => f.n).map((f) => `${f.label} ${f.n}`).join(", ")}>
                {flow
                  .filter((f) => f.n)
                  .map((f) => (
                    <i key={f.key} className={`block ${f.c}`} style={{ flexGrow: f.n }} />
                  ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {flow.map((f) => (
                  <Link key={f.key} href={f.href} className="rounded-lg p-2 hover:bg-panel">
                    <span className="flex items-center gap-1.5 text-[12.5px] text-mute">
                      <i className={`block size-2 rounded-full ${f.c}`} aria-hidden /> {f.label}
                    </span>
                    <b className="block text-[20px] font-semibold tabular-nums">{f.n}</b>
                  </Link>
                ))}
              </div>
            </Card>
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            <Card title={`${monthName} sales`} aside={`${month.count} sold`}>
              <div className="flex items-center gap-4">
                <svg viewBox="0 0 36 36" className="size-20 flex-none -rotate-90" role="img" aria-label={`${Math.round(ring * 100)}% of takings is profit`}>
                  <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--panel)" strokeWidth="4" />
                  {ring > 0 ? <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--acc)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${ring * 100} 100`} pathLength={100} /> : null}
                </svg>
                <dl className="grid gap-0.5 text-[13.5px]">
                  <dt className="text-mute">Taken</dt>
                  <dd className="text-[18px] font-semibold tabular-nums">{money(month.revenueCents)}</dd>
                  <dt className="text-mute">{month.profitCents < 0 ? "Loss" : "Profit"}</dt>
                  <dd className={`font-semibold tabular-nums ${month.profitCents < 0 ? "text-red" : "text-acc"}`}>{money(Math.abs(month.profitCents))}</dd>
                </dl>
              </div>
            </Card>
            <Card title="Tied up in stock" aside="at cost">
              <p className="text-[24px] font-semibold tabular-nums">{money(stockCents)}</p>
              <div className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full bg-panel" role="img" aria-label={`${money(listedCents)} of it is listed`}>
                {listedCents ? <i className="block bg-blu/80" style={{ flexGrow: listedCents }} /> : null}
                {stockCents - listedCents > 0 ? <i className="block bg-mute/40" style={{ flexGrow: stockCents - listedCents }} /> : null}
              </div>
              <p className="mt-1.5 text-[13px] text-mute">{money(listedCents)} of it is listed for sale</p>
            </Card>
            <Card title="Listed" aside={listed.length ? undefined : "nothing listed"}>
              {listed.length ? (
                <ul className="grid gap-1.5">
                  {listed.map((l) => (
                    <li key={l.tag}>
                      <Link href={`/items/${l.tag}`} className="flex items-center gap-2 text-[13.5px] hover:underline">
                        <span className="min-w-0 flex-1 truncate">{l.name}</span>
                        <span className="tabular-nums text-mute">{l.askingCents !== null ? money(l.askingCents) : "no price"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-mute">List something from its item page.</p>
              )}
            </Card>
          </div>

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
                  <Link href="/testing" className="ml-auto text-[14px] font-medium text-acc">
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
          {sales.length ? (
            <Card title="Recent sales">
              <ul className="grid gap-2">
                {sales.map((s) => (
                  <li key={s.tag}>
                    <Link href={`/items/${s.tag}`} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg p-1 hover:bg-panel">
                      <span className="studio grid size-10 place-items-center overflow-hidden rounded-lg">
                        {s.coverPhotoId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/photos/${s.coverPhotoId}?s=t`} alt="" className="size-full object-cover" />
                        ) : (
                          <Art kind={s.art} className="w-7" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-medium">{s.name}</span>
                        <span className="block truncate text-[12.5px] text-mute">
                          {s.soldAt ? shortDate(s.soldAt) : ""}
                          {s.soldOn ? ` · ${MARKETPLACE[s.soldOn] ?? s.soldOn}` : ""} · {money(s.soldCents ?? 0)}
                        </span>
                      </span>
                      <b className={`text-[14px] font-semibold tabular-nums ${(s.profitCents ?? 0) < 0 ? "text-red" : "text-acc"}`}>
                        {(s.profitCents ?? 0) < 0 ? "−" : "+"}
                        {money(Math.abs(s.profitCents ?? 0))}
                      </b>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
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
