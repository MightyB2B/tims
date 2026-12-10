import Link from "next/link";
import { cx } from "@/components/ui";
import { PERIODS, periodRange, type Period } from "@/lib/budget-rules";

const LABEL: Record<Period, string> = { month: "This month", last: "Last month", quarter: "This quarter", year: "This year", custom: "Custom" };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const long = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** The period in the URL (?p=quarter, or ?p=custom&from=…&to=…), with its date range and a label. */
export function readPeriod(sp: SP, now = new Date()) {
  const p = (PERIODS as readonly string[]).includes(one(sp.p) ?? "") ? (one(sp.p) as Period) : "month";
  const { from, to } = periodRange(p, now, { from: one(sp.from), to: one(sp.to) });
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
  const params = new URLSearchParams();
  if (p !== "month") params.set("p", p);
  if (p === "custom") {
    params.set("from", ymd(from));
    params.set("to", ymd(last));
  }
  return { p, from, to, label: `${LABEL[p]} · ${long(from)} to ${long(last)}`, query: params.toString(), fromYmd: ymd(from), toYmd: ymd(last) };
}

/** Pill tabs for the period, plus from/to boxes when Custom is picked. Keeps any other query (`keep`). */
export function PeriodTabs({ base, period, keep = {} }: { base: string; period: ReturnType<typeof readPeriod>; keep?: Record<string, string | undefined> }) {
  const href = (p: Period) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(keep)) if (v) q.set(k, v);
    if (p !== "month") q.set("p", p);
    if (p === "custom") {
      q.set("from", period.fromYmd);
      q.set("to", period.toYmd);
    }
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  return (
    <div className="mb-5 grid gap-2">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 text-[13px]">
        {PERIODS.map((p) => (
          <Link key={p} href={href(p)} aria-current={p === period.p ? "page" : undefined} className={cx("flex-none rounded-full border px-3 py-1.5", p === period.p ? "border-ink" : "border-line text-mute")}>
            {LABEL[p]}
          </Link>
        ))}
      </div>
      {period.p === "custom" ? (
        <form action={base} className="flex flex-wrap items-end gap-2 text-[13px]">
          {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
          <input type="hidden" name="p" value="custom" />
          <label className="grid gap-1">
            <span className="text-mute">From</span>
            <input type="date" name="from" defaultValue={period.fromYmd} className="h-10 rounded-lg border border-line bg-bg px-2" />
          </label>
          <label className="grid gap-1">
            <span className="text-mute">To</span>
            <input type="date" name="to" defaultValue={period.toYmd} className="h-10 rounded-lg border border-line bg-bg px-2" />
          </label>
          <button className="min-h-10 rounded-xl border border-line px-3 font-medium hover:bg-panel">Apply</button>
        </form>
      ) : null}
    </div>
  );
}
