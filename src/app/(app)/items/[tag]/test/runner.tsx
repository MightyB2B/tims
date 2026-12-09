"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, Check, Minus, X } from "lucide-react";
import { Art } from "@/components/art";
import { Alert, Button, cx, Textarea } from "@/components/ui";
import { STATUS, TEST } from "@/lib/labels";
import { runCounts, runOutcome, suggestedStatus, type RunStep, type StepResult } from "@/lib/testing";
import { answerStepAction, cancelRunAction, finishRunAction } from "@/app/(app)/testing/actions";

const ANSWERS: { r: StepResult; label: string; icon: typeof Check; cls: string }[] = [
  { r: "fail", label: "Fail", icon: X, cls: "bg-redbg text-red" },
  { r: "skip", label: "Skip", icon: Minus, cls: "bg-panel text-mute" },
  { r: "pass", label: "Pass", icon: Check, cls: "bg-accbg text-acc" },
];
const MARK: Record<StepResult, { icon: typeof Check; cls: string }> = {
  pass: { icon: Check, cls: "bg-accbg text-acc" },
  fail: { icon: X, cls: "bg-redbg text-red" },
  skip: { icon: Minus, cls: "bg-panel text-mute" },
};
const NEXT = ["in_stock", "for_parts", "testing", "scrapped"] as const;

export function Runner({
  tag,
  runId,
  name,
  templateName,
  photoId,
  art,
  initialSteps,
}: {
  tag: string;
  runId: number;
  name: string;
  templateName: string | null;
  photoId: string | null;
  art: string;
  initialSteps: RunStep[];
}) {
  const [steps, setSteps] = useState(initialSteps);
  const firstOpen = initialSteps.findIndex((s) => s.result === null);
  const [at, setAt] = useState(firstOpen === -1 ? initialSteps.length : firstOpen);
  const [note, setNote] = useState(initialSteps[at]?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const go = (i: number) => {
    setAt(i);
    setNote(steps[i]?.note ?? "");
    setError(null);
  };

  const answer = (r: StepResult) => {
    const i = at;
    const before = steps;
    const next = steps.map((s, k) => (k === i ? { ...s, result: r, ...(note.trim() ? { note: note.trim() } : { note: undefined }) } : s));
    setSteps(next); // answer straight away, save in the background
    const following = next.findIndex((s, k) => k > i && s.result === null);
    go(following === -1 ? (next.findIndex((s) => s.result === null) === -1 ? next.length : next.findIndex((s) => s.result === null)) : following);
    startSaving(async () => {
      const res = await answerStepAction(runId, { index: i, result: r, note: note.trim() });
      if ("error" in res && res.error) {
        setSteps(before);
        setAt(i);
        setError(res.error);
      }
    });
  };

  const counts = runCounts(steps);
  const outcome = runOutcome(steps);
  const step = steps[at];

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      {/* Progress: one segment per step, coloured by its answer. */}
      <div className="flex gap-1" role="img" aria-label={`${steps.length - counts.open} of ${steps.length} steps answered`}>
        {steps.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => go(i)}
            aria-label={`Go to step ${i + 1}`}
            className={cx(
              "h-2 flex-1 rounded-full transition",
              s.result === "pass" ? "bg-acc" : s.result === "fail" ? "bg-red" : s.result === "skip" ? "bg-mute/50" : "bg-line",
              i === at && "outline outline-2 outline-offset-2 outline-ink/40",
            )}
          />
        ))}
      </div>
      {error ? <Alert>{error}</Alert> : null}

      {step ? (
        <section className="grid min-h-[68dvh] grid-rows-[auto_1fr_auto] gap-4 rounded-2xl border border-line bg-win p-4" aria-live="polite">
          <header className="flex items-center gap-3">
            <span className="studio grid size-16 flex-none place-items-center overflow-hidden rounded-xl">
              {photoId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/photos/${photoId}?s=t`} alt="" className="size-full object-cover" />
              ) : (
                <Art kind={art} className="w-[70%]" />
              )}
            </span>
            <div className="min-w-0 text-[13px] text-mute">
              <b className="block truncate text-[14px] font-semibold text-ink">{name}</b>
              <span className="font-mono">{tag}</span> · {templateName ?? "Checklist"} · Step {at + 1} of {steps.length}
            </div>
          </header>
          <div className="grid content-center gap-3 py-4 text-center">
            <h2 className="text-balance text-[26px] font-bold leading-tight tracking-tight">{step.q}</h2>
            {step.hint ? <p className="text-[15px] text-mute">{step.hint}</p> : null}
            <label className="mx-auto mt-2 grid w-full max-w-md gap-1 text-left text-[13px] text-mute">
              Note (optional)
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="min-h-16 text-[15px]" placeholder="What you saw" />
            </label>
          </div>
          <div className="grid gap-2">
            <div className="grid grid-cols-3 gap-2">
              {ANSWERS.map((a) => (
                <button
                  key={a.r}
                  type="button"
                  onClick={() => answer(a.r)}
                  className={cx(
                    "flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-[15px] font-semibold transition active:scale-[.98]",
                    a.cls,
                    step.result === a.r && "ring-2 ring-current",
                  )}
                >
                  <a.icon className="size-5" aria-hidden />
                  {a.label}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-[13px]">
              <button type="button" onClick={() => go(Math.max(0, at - 1))} disabled={at === 0} className="flex min-h-11 items-center gap-1 px-2 text-mute disabled:opacity-40">
                <ArrowLeft className="size-4" aria-hidden /> Back
              </button>
              <button type="button" onClick={() => go(steps.length)} className="min-h-11 px-2 text-mute hover:text-ink">
                Review and finish
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="grid gap-4 rounded-2xl border border-line bg-win p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[20px] font-bold">Result: {TEST[outcome]?.label}</h2>
            <span className="text-[13px] text-mute">
              {counts.pass} passed · {counts.fail} failed · {counts.skip} skipped{counts.open ? ` · ${counts.open} not answered` : ""}
            </span>
          </div>
          <ol className="grid gap-1">
            {steps.map((s, i) => {
              const m = s.result ? MARK[s.result] : null;
              return (
                <li key={i}>
                  <button type="button" onClick={() => go(i)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-[14px] hover:bg-panel">
                    <span className={cx("grid size-7 flex-none place-items-center rounded-full", m?.cls ?? "border border-dashed border-line")}>
                      {m ? <m.icon className="size-4" aria-label={s.result ?? ""} /> : <span className="sr-only">Not answered</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      {s.q}
                      {s.note ? <span className="block truncate text-[12.5px] text-mute">{s.note}</span> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <form action={finishRunAction.bind(null, tag, runId)} className="grid gap-3 border-t border-line pt-4">
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[13px] font-medium">Then move it to</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {NEXT.map((s) => (
                  <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-[14px] has-[:checked]:border-acc">
                    <input type="radio" name="status" value={s} defaultChecked={s === suggestedStatus(outcome)} className="accent-[var(--acc)]" />
                    {STATUS[s]?.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1 text-[13px] font-medium">
              Notes
              <Textarea name="notes" maxLength={4000} placeholder="Anything to remember about this test" />
            </label>
            <Button disabled={saving}>{saving ? "Saving answers…" : `Finish: ${TEST[outcome]?.label}`}</Button>
          </form>
          <form action={cancelRunAction.bind(null, tag, runId)}>
            <details>
              <summary className="cursor-pointer text-[13px] text-mute">Abandon this test</summary>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[14px]">
                <span className="text-mute">The answers are thrown away and the item stays as it is.</span>
                <Button variant="secondary">Abandon test</Button>
              </div>
            </details>
          </form>
        </section>
      )}
    </div>
  );
}
