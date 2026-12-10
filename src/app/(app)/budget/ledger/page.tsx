import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { Art } from "@/components/art";
import { Alert, ButtonLink, cx, DownloadLink, Empty, PageHead } from "@/components/ui";
import { loadLedger } from "@/lib/budget";
import { filterRows, summarize } from "@/lib/budget-rules";
import { BUCKET, INCOME_SOURCE, money, shortDate } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { PeriodTabs, readPeriod } from "../period";

export const metadata = { title: "Ledger" };

const KINDS: Record<string, string> = { in: "Money in", out: "Money out", ...INCOME_SOURCE, ...BUCKET };
const ART: Record<string, string> = { resale: "console", repair: "phone", stock: "console", part: "chip", tool: "tool", supply: "box", shipping: "box" };

export default async function LedgerPage({ searchParams }: PageProps<"/budget/ledger">) {
  await requireUser("editor");
  const sp = await searchParams;
  const period = readPeriod(sp);
  const kind = typeof sp.kind === "string" && sp.kind in KINDS ? sp.kind : undefined;
  const q = (typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "") || undefined;
  const rows = filterRows(await loadLedger(period.from, period.to), kind, q);
  const s = summarize(rows);
  const keep = { kind, q };
  const query = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(period.query);
    for (const [k, v] of Object.entries({ ...keep, ...patch })) if (v) p.set(k, v);
    const str = p.toString();
    return str ? `?${str}` : "";
  };

  return (
    <>
      <nav className="mb-1 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href={`/budget${period.query ? `?${period.query}` : ""}`} className="hover:text-ink">
          Budget
        </Link>{" "}
        / Ledger
      </nav>
      <PageHead
        title="Ledger"
        sub={`${period.label} · ${rows.length} row${rows.length === 1 ? "" : "s"} · ${money(s.inCents)} in, ${money(s.outCents)} out`}
        actions={
          <>
            <DownloadLink href={`/api/export/ledger${query({})}`} title="Every export is written to the audit log.">
              <Download className="size-4" aria-hidden /> CSV
            </DownloadLink>
            <ButtonLink href="/budget/expenses/new">
              <Plus className="size-4" aria-hidden /> Add expense
            </ButtonLink>
          </>
        }
      />
      {sp.added ? (
        <div className="mb-4">
          <Alert tone="ok">Expense added.</Alert>
        </div>
      ) : null}
      <PeriodTabs base="/budget/ledger" period={period} keep={keep} />
      <form action="/budget/ledger" className="mb-3 flex flex-wrap gap-2 sm:flex-nowrap">
        {Object.entries(Object.fromEntries(new URLSearchParams(period.query))).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input name="q" defaultValue={q} placeholder="Filter by name, vendor, order, ticket or tag…" aria-label="Filter the ledger" className="h-11 w-full min-w-0 rounded-lg border sm:w-auto sm:flex-1 border-line bg-bg px-3 outline-none focus:border-acc" />
        <select name="kind" defaultValue={kind ?? ""} aria-label="Kind" className="h-11 min-w-0 flex-1 rounded-lg sm:flex-none border border-line bg-bg px-3 text-[14px]">
          <option value="">Everything</option>
          {Object.entries(KINDS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <button className="min-h-11 rounded-xl border border-line px-3 text-[14px] font-medium hover:bg-panel">Filter</button>
      </form>

      {rows.length === 0 ? (
        <Empty art={<Art kind="box" className="w-24" />} title="Nothing here">
          {q || kind ? "Try a different filter or period." : "No money moved in this period."}
        </Empty>
      ) : (
        <ul className="grid divide-y divide-line overflow-hidden rounded-2xl border border-line bg-win">
          {rows.map((r, i) => (
            <li key={`${r.href}-${r.group}-${i}`}>
              <Link href={r.href} className="flex items-center gap-3 px-3 py-2.5 hover:bg-panel/60">
                <span className="studio grid size-11 flex-none place-items-center overflow-hidden rounded-lg">
                  <Art kind={ART[r.group] ?? "box"} className="w-[70%]" />
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5 text-[13.5px] leading-snug">
                  <b className="truncate font-medium">{r.title}</b>
                  <span className="truncate text-[12.5px] text-mute">
                    {shortDate(r.at)} · {KINDS[r.group]} · {r.sub}
                  </span>
                </span>
                <span className={cx("flex-none tabular-nums text-[14px]", r.dir === "in" && r.amountCents >= 0 ? "text-acc" : r.dir === "in" ? "text-red" : "")}>
                  {r.dir === "in" ? (r.amountCents < 0 ? "−" : "+") : "−"}
                  {money(Math.abs(r.amountCents))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
