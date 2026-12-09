import Link from "next/link";
import { ClipboardCheck, Play, RotateCcw } from "lucide-react";
import { Art } from "@/components/art";
import { ButtonLink, Card, Empty, PageHead, Pill } from "@/components/ui";
import { money, shortDate, STATUS, TEST } from "@/lib/labels";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { recentRuns, testingQueue } from "@/lib/test-data";

export const metadata = { title: "Testing" };

export default async function TestingPage() {
  const user = await requireUser();
  const canEdit = hasRole(user.role, "editor");
  const [queue, recent] = await Promise.all([testingQueue(), recentRuns()]);

  return (
    <>
      <PageHead
        title="Testing"
        sub="Everything waiting on the bench, oldest first."
        actions={
          <ButtonLink href="/testing/checklists" variant="secondary">
            <ClipboardCheck className="size-4" aria-hidden /> Checklists
          </ButtonLink>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Testing queue">
          {queue.length ? (
            <ul className="grid gap-2">
              {queue.map((q) => {
                const days = q.waitingDays;
                const st = STATUS[q.status];
                return (
                  <li key={q.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-win p-2 pr-3">
                    <Link href={`/items/${q.tag}`} className="studio grid size-16 flex-none place-items-center overflow-hidden rounded-xl">
                      {q.coverPhotoId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/photos/${q.coverPhotoId}?s=t`} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <Art kind={q.art ?? "box"} className="w-[70%]" />
                      )}
                    </Link>
                    <div className="min-w-0 flex-1 basis-48">
                      <Link href={`/items/${q.tag}`} className="block truncate text-[15px] font-semibold hover:underline">
                        {q.name}
                      </Link>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-mute">
                        <span className="font-mono">{q.tag}</span>
                        <span>{money(q.costCents)}</span>
                        <span>{days === 0 ? "in today" : `waiting ${days} day${days === 1 ? "" : "s"}`}</span>
                        <span>{q.templateName ?? "No checklist"}</span>
                      </span>
                      {q.run ? (
                        <span className="mt-1.5 flex items-center gap-2 text-[12px] text-mute">
                          <span className="h-1.5 w-28 overflow-hidden rounded-full bg-line">
                            <span className="block h-full rounded-full bg-amb" style={{ width: `${(q.run.done / Math.max(1, q.run.total)) * 100}%` }} />
                          </span>
                          {q.run.done} of {q.run.total}
                        </span>
                      ) : null}
                    </div>
                    {st ? <Pill tone={st.tone}>{st.label}</Pill> : null}
                    {canEdit ? (
                      <ButtonLink href={`/items/${q.tag}/test`} variant={q.run ? "primary" : "secondary"}>
                        {q.run ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                        {q.run ? "Resume" : "Test"}
                      </ButtonLink>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty art={<Art kind="console" className="w-24" />} title="Nothing waiting to test">
              Items you receive land here. Their status moves to Testing when you start, and to In stock or For parts when you finish.
            </Empty>
          )}
        </section>

        <Card title="Recently tested" aside={recent.length || undefined}>
          {recent.length ? (
            <ul className="grid gap-2">
              {recent.map((r) => {
                const t = r.result ? TEST[r.result] : null;
                return (
                  <li key={r.id}>
                    <Link href={`/items/${r.tag}`} className="flex items-center gap-2.5 rounded-lg p-1 hover:bg-panel">
                      <span className="studio grid size-10 flex-none place-items-center overflow-hidden rounded-lg">
                        {r.coverPhotoId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/photos/${r.coverPhotoId}?s=t`} alt="" loading="lazy" className="size-full object-cover" />
                        ) : (
                          <Art kind={r.art ?? "box"} className="w-[70%]" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 text-[13.5px] leading-snug">
                        <b className="block truncate font-medium">{r.name}</b>
                        <span className="text-[12px] text-mute">{r.finishedAt ? shortDate(r.finishedAt) : ""}</span>
                      </span>
                      {t ? <Pill tone={t.tone}>{t.label}</Pill> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-[14px] text-mute">No finished tests yet.</p>
          )}
        </Card>
      </div>
    </>
  );
}
