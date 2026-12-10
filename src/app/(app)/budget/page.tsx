import Link from "next/link";
import { List, Plus, SlidersHorizontal } from "lucide-react";
import { ButtonLink, Card, cx, PageHead, Pill } from "@/components/ui";
import { budgetTargets, loadLedger, salesByMarketplace } from "@/lib/budget";
import { inRange, lastTwelveMonths, limitTone, periodRange, summarize } from "@/lib/budget-rules";
import { BUCKET, INCOME_SOURCE, MARKETPLACE, money } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { PeriodTabs, readPeriod } from "./period";

export const metadata = { title: "Budget" };

const TONE_BAR = { ok: "bg-acc", tst: "bg-amb", bad: "bg-red" } as const;

/** One labelled horizontal bar, as used across the breakdowns. */
function BarRow({ label, cents, max, href, tone }: { label: string; cents: number; max: number; href?: string; tone?: string }) {
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-2 text-[13.5px]">
        <span className="truncate">{label}</span>
        <span className="tabular-nums">{money(cents)}</span>
      </span>
      <span className="block h-1.5 overflow-hidden rounded-full bg-line/60">
        <span className={cx("block h-full rounded-full", tone ?? "bg-ink/40")} style={{ width: `${max > 0 ? Math.max(0, Math.min(100, (cents / max) * 100)) : 0}%` }} />
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="grid gap-1 rounded-lg hover:bg-panel/60">
      {body}
    </Link>
  ) : (
    <div className="grid gap-1">{body}</div>
  );
}

export default async function BudgetPage({ searchParams }: PageProps<"/budget">) {
  await requireUser("editor");
  const now = new Date();
  const period = readPeriod(await searchParams, now);
  const yearFrom = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const monthRange = periodRange("month", now);
  // One load covers the chart, this month's limits and the chosen period.
  const loadFrom = period.from < yearFrom ? period.from : yearFrom;
  const loadTo = period.to > monthRange.to ? period.to : monthRange.to;
  const [all, targets, markets] = await Promise.all([loadLedger(loadFrom, loadTo), budgetTargets(), salesByMarketplace(period.from, period.to)]);
  const rows = all.filter((r) => inRange(r, period.from, period.to));
  const s = summarize(rows);
  const months = lastTwelveMonths(all, now);
  const monthMax = Math.max(1, ...months.flatMap((m) => [m.inCents, m.outCents]));
  const thisMonth = summarize(all.filter((r) => inRange(r, monthRange.from, monthRange.to)));
  const outBuckets = Object.keys(BUCKET)
    .map((b) => ({ b, cents: s.byGroup.get(b) ?? 0 }))
    .filter((x) => x.cents)
    .sort((a, b) => b.cents - a.cents);
  const inSources = Object.keys(INCOME_SOURCE).map((k) => ({ k, cents: s.byGroup.get(k) ?? 0 }));
  const bigOut = Math.max(1, ...outBuckets.map((x) => x.cents));
  const bigIn = Math.max(1, ...inSources.map((x) => x.cents), ...markets.values());
  const both = Math.max(1, s.inCents + s.outCents);
  const ledger = (extra: string) => `/budget/ledger?${[period.query, extra].filter(Boolean).join("&")}`;

  return (
    <>
      <PageHead
        title="Budget"
        sub={`${period.label}. Cash basis: money in and out on the day it moved.`}
        actions={
          <>
            <ButtonLink href={ledger("")} variant="secondary">
              <List className="size-4" aria-hidden /> Ledger
            </ButtonLink>
            <ButtonLink href="/budget/expenses/new">
              <Plus className="size-4" aria-hidden /> Add expense
            </ButtonLink>
          </>
        }
      />
      <PeriodTabs base="/budget" period={period} />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card title="Money in">
          <p className="mb-2 text-[26px] font-bold tabular-nums tracking-tight">{money(s.inCents)}</p>
          <span className="block h-2 overflow-hidden rounded-full bg-line/60" role="img" aria-label={`${Math.round((Math.max(0, s.inCents) / both) * 100)}% of the money that moved came in`}>
            <span className="block h-full rounded-full bg-acc" style={{ width: `${(Math.max(0, s.inCents) / both) * 100}%` }} />
          </span>
          <p className="mt-2 text-[12.5px] text-mute">Sales after fees and postage, and repair payments less refunds.</p>
        </Card>
        <Card title="Money out">
          <p className="mb-2 text-[26px] font-bold tabular-nums tracking-tight">{money(s.outCents)}</p>
          <span className="block h-2 overflow-hidden rounded-full bg-line/60" role="img" aria-label={`${Math.round((s.outCents / both) * 100)}% of the money that moved went out`}>
            <span className="block h-full rounded-full bg-ink/50" style={{ width: `${(s.outCents / both) * 100}%` }} />
          </span>
          <p className="mt-2 text-[12.5px] text-mute">Purchase orders on their order date, and expenses.</p>
        </Card>
        <Card title="Net">
          <p className={cx("mb-2 text-[26px] font-bold tabular-nums tracking-tight", s.netCents < 0 ? "text-red" : "text-acc")}>
            {s.netCents < 0 ? "−" : ""}
            {money(Math.abs(s.netCents))}
          </p>
          <Pill tone={s.netCents < 0 ? "bad" : "ok"}>{s.netCents < 0 ? "Spent more than came in" : "More came in than went out"}</Pill>
          <p className="mt-2 text-[12.5px] text-mute">Buying stock shows here as money out. Profit per item stays on each item and order.</p>
        </Card>
      </div>

      <Card title="Last 12 months" className="mb-4">
        <ol className="grid gap-2.5">
          {months.map((m) => (
            <li key={m.from.toISOString()} className="grid grid-cols-[3.25rem_minmax(0,1fr)_6.5rem] items-center gap-3 text-[12.5px]">
              <span className="text-mute">{m.from.toLocaleDateString("en-US", { month: "short", year: m.from.getMonth() === 0 || m === months[0] ? "2-digit" : undefined })}</span>
              <span className="grid gap-1" role="img" aria-label={`${money(m.inCents)} in, ${money(m.outCents)} out`}>
                <span className="block h-1.5 rounded-full bg-acc" style={{ width: `${(Math.max(0, m.inCents) / monthMax) * 100}%` }} />
                <span className="block h-1.5 rounded-full bg-ink/50" style={{ width: `${(m.outCents / monthMax) * 100}%` }} />
              </span>
              <span className="grid text-right tabular-nums leading-tight">
                <span>{money(m.inCents)}</span>
                <span className="text-mute">{money(m.outCents)}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 flex gap-4 text-[12px] text-mute">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-acc" /> In
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-ink/50" /> Out
          </span>
        </p>
      </Card>

      <div className="mb-4 grid gap-4 min-[900px]:grid-cols-2">
        <Card title="Where it went">
          {outBuckets.length ? (
            <div className="grid gap-3">
              {outBuckets.map((x) => (
                <BarRow key={x.b} label={BUCKET[x.b]} cents={x.cents} max={bigOut} href={ledger(`kind=${x.b}`)} />
              ))}
            </div>
          ) : (
            <p className="text-[14px] text-mute">Nothing spent in this period.</p>
          )}
        </Card>
        <Card title="Where it came from">
          <div className="grid gap-3">
            {inSources.map((x) => (
              <BarRow key={x.k} label={INCOME_SOURCE[x.k]} cents={x.cents} max={bigIn} href={ledger(`kind=${x.k}`)} tone="bg-acc" />
            ))}
            {markets.size ? (
              <div className="grid gap-2 border-t border-line pt-3">
                <p className="text-[12.5px] text-mute">Resale by marketplace</p>
                {[...markets.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, cents]) => (
                    <BarRow key={k} label={MARKETPLACE[k] ?? "Other"} cents={cents} max={bigIn} />
                  ))}
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      <Card
        title={`Monthly limits · ${now.toLocaleDateString("en-US", { month: "long" })}`}
        aside={
          <ButtonLink href="/budget/limits" variant="ghost" className="min-h-9 px-2 text-[13px]">
            <SlidersHorizontal className="size-3.5" aria-hidden /> Set limits
          </ButtonLink>
        }
      >
        {targets.size ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[...targets.entries()].map(([b, limit]) => {
              const spent = thisMonth.byGroup.get(b) ?? 0;
              const tone = limitTone(spent, limit);
              return (
                <div key={b} className="grid gap-1">
                  <span className="flex items-baseline justify-between gap-2 text-[13.5px]">
                    <span className="truncate">{BUCKET[b]}</span>
                    <span className="tabular-nums">
                      {money(spent)} <span className="text-mute">of {money(limit)}</span>
                    </span>
                  </span>
                  <span className="block h-2 overflow-hidden rounded-full bg-line/60" role="img" aria-label={`${Math.round((spent / Math.max(1, limit)) * 100)}% of the limit`}>
                    <span className={cx("block h-full rounded-full", TONE_BAR[tone])} style={{ width: `${Math.min(100, (spent / Math.max(1, limit)) * 100)}%` }} />
                  </span>
                  {tone === "bad" ? <span className="text-[12px] text-red">{money(spent - limit)} over</span> : tone === "tst" ? <span className="text-[12px] text-amb">Nearly there</span> : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-[14px] text-mute">No limits yet. Set a monthly limit for any kind of spending, and it shows here as a bar that turns amber at 80% and red when you go over.</p>
        )}
      </Card>
    </>
  );
}
