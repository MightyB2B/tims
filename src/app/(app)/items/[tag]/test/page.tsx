import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardCheck, Play } from "lucide-react";
import { Alert, Button, ButtonLink, Card, Field, PageHead, Select } from "@/components/ui";
import { getItemByTag } from "@/lib/inventory";
import { dateTime, STATUS, TEST } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { itemRuns, listTemplates, openRun, templateForItem } from "@/lib/test-data";
import { runCounts } from "@/lib/testing";
import { quickResultAction, startRunAction } from "@/app/(app)/testing/actions";
import { Runner } from "./runner";

export async function generateMetadata({ params }: PageProps<"/items/[tag]/test">) {
  return { title: `Test ${(await params).tag.toUpperCase()}` };
}

export default async function TestItemPage({ params, searchParams }: PageProps<"/items/[tag]/test">) {
  await requireUser("editor");
  const row = await getItemByTag((await params).tag.toUpperCase());
  if (!row) notFound();
  const it = row.item;
  const sp = await searchParams;
  const run = await openRun(it.id);

  if (run) {
    return (
      <>
        <nav className="mb-3 text-[13px] text-mute" aria-label="Breadcrumb">
          <Link href="/testing" className="hover:text-ink">
            Testing
          </Link>{" "}
          /{" "}
          <Link href={`/items/${it.tag}`} className="hover:text-ink">
            {it.name}
          </Link>
        </nav>
        <Runner tag={it.tag} runId={run.id} name={it.name} templateName={run.templateName} photoId={it.coverPhotoId} art={row.art ?? "box"} initialSteps={run.steps} />
      </>
    );
  }

  const [suggested, templates, past] = await Promise.all([templateForItem(it), listTemplates(), itemRuns(it.id, 5)]);
  const usable = templates.filter((t) => t.stepCount > 0);

  return (
    <>
      <nav className="mb-1 text-[13px] text-mute" aria-label="Breadcrumb">
        <Link href="/testing" className="hover:text-ink">
          Testing
        </Link>{" "}
        /{" "}
        <Link href={`/items/${it.tag}`} className="hover:text-ink">
          {it.name}
        </Link>
      </nav>
      <PageHead title={`Test ${it.name}`} sub={<span className="font-mono">{it.tag}</span>} />
      {sp.error === "nochecklist" ? (
        <div className="mb-4">
          <Alert>That checklist has no steps. Pick another one, or record the result directly.</Alert>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Run a checklist">
          {usable.length ? (
            <form action={startRunAction.bind(null, it.tag)} className="grid gap-3">
              <Field
                label="Checklist"
                htmlFor="templateId"
                hint={suggested ? `Suggested by the item's ${suggested.source === "model" ? "Model" : "category"}.` : "This item's Model and category don't name a checklist, so pick one."}
              >
                <Select id="templateId" name="templateId" defaultValue={suggested?.id ?? usable[0].id}>
                  {usable.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.stepCount} step{t.stepCount === 1 ? "" : "s"}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button>
                <Play className="size-4" aria-hidden /> Start test
              </Button>
              <p className="text-[13px] text-mute">One question per screen. Answers save as you go, so you can stop and pick it up on another device.</p>
            </form>
          ) : (
            <div className="grid gap-3 text-[14px] text-mute">
              <p>There are no checklists yet.</p>
              <ButtonLink href="/testing/checklists/new" variant="secondary">
                <ClipboardCheck className="size-4" aria-hidden /> Make a checklist
              </ButtonLink>
            </div>
          )}
        </Card>

        <Card title="Or just record the result">
          <form action={quickResultAction.bind(null, it.tag)} className="grid gap-3">
            <fieldset className="grid grid-cols-3 gap-2">
              <legend className="sr-only">Result</legend>
              {(["working", "partial", "dead"] as const).map((r) => (
                <label key={r} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line px-2 text-[14px] has-[:checked]:border-acc">
                  <input type="radio" name="result" value={r} required className="accent-[var(--acc)]" />
                  {TEST[r]?.label}
                </label>
              ))}
            </fieldset>
            <Field label="Then move it to" htmlFor="status">
              <Select id="status" name="status" defaultValue="in_stock">
                {(["in_stock", "for_parts", "testing", "scrapped"] as const).map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s]?.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Button variant="secondary">Save result</Button>
          </form>
        </Card>
      </div>

      {past.length ? (
        <Card title="Earlier tests" className="mt-4">
          <ul className="grid gap-2 text-[14px]">
            {past.map((r) => {
              const c = runCounts(r.steps);
              return (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <b className="font-medium">{r.result ? TEST[r.result]?.label : "Not finished"}</b> · {r.templateName ?? "Checklist"}
                  </span>
                  <span className="text-[13px] text-mute">
                    {c.pass} passed, {c.fail} failed · {dateTime(r.finishedAt ?? r.startedAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
