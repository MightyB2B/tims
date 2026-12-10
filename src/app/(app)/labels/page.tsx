import { Button, Card, PageHead } from "@/components/ui";
import { listItems, listLocations, locationLabel } from "@/lib/inventory";
import { requireUser } from "@/lib/session";
import { listTools } from "@/lib/tools";

export const metadata = { title: "Labels" };

export default async function LabelsPage() {
  await requireUser();
  const [items, locs, tools] = await Promise.all([listItems({ limit: 300 }), listLocations(), listTools({ view: "active" })]);
  return (
    <>
      <PageHead title="Labels" sub="Pick what to label. Each label has a QR code that opens the item, tool or location in TIMS." />
      <form action="/labels/print" className="grid gap-5 lg:grid-cols-2">
        <Card title="Locations" aside={`${locs.length}`}>
          <div className="grid max-h-[60vh] gap-0.5 overflow-y-auto">
            {locs.map((l) => (
              <label key={l.id} className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-[14px] hover:bg-panel">
                <input type="checkbox" name="locations" value={l.code} className="size-4 accent-[var(--acc)]" />
                <span className="truncate">{locationLabel(locs, l.id)}</span>
                <span className="ml-auto font-mono text-[12px] text-mute">{l.code}</span>
              </label>
            ))}
            {locs.length === 0 ? <p className="text-[14px] text-mute">No locations yet.</p> : null}
          </div>
        </Card>
        <Card title="Items" aside={`${items.length}`}>
          <div className="grid max-h-[60vh] gap-0.5 overflow-y-auto">
            {items.map((i) => (
              <label key={i.id} className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-[14px] hover:bg-panel">
                <input type="checkbox" name="items" value={i.tag} className="size-4 accent-[var(--acc)]" />
                <span className="truncate">{i.name}</span>
                <span className="ml-auto font-mono text-[12px] text-mute">{i.tag}</span>
              </label>
            ))}
            {items.length === 0 ? <p className="text-[14px] text-mute">No items yet.</p> : null}
          </div>
        </Card>
        <Card title="Tools" aside={`${tools.length}`}>
          <div className="grid max-h-[60vh] gap-0.5 overflow-y-auto">
            {tools.map(({ tool: t }) => (
              <label key={t.id} className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-[14px] hover:bg-panel">
                <input type="checkbox" name="tools" value={t.code} className="size-4 accent-[var(--acc)]" />
                <span className="truncate">{t.name}</span>
                <span className="ml-auto font-mono text-[12px] text-mute">{t.code}</span>
              </label>
            ))}
            {tools.length === 0 ? <p className="text-[14px] text-mute">No tools yet.</p> : null}
          </div>
        </Card>
        <div className="lg:col-span-2">
          <Button type="submit">Make labels</Button>
        </div>
      </form>
    </>
  );
}
