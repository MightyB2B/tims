"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { category, item, ITEM_STATUSES, model, testRun, testTemplate, TEST_RESULTS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getItemByTag, logEvent } from "@/lib/inventory";
import { parseMoney, STATUS, TEST } from "@/lib/labels";
import { assertUser } from "@/lib/session";
import { templateForItem } from "@/lib/test-data";
import { MAX_STEPS, parseRunSteps, parseSteps, runCounts, runOutcome, startSteps, type TemplateStep } from "@/lib/testing";

/* ───────────── Checklists ───────────── */

export type StepDraft = { q: string; hint: string };
export type TemplateFormState = { error?: string; fields?: Record<string, string>; steps?: StepDraft[]; categoryIds?: number[] } | undefined;

const Id = z.coerce.number().int().positive();

function readSteps(form: FormData): StepDraft[] {
  const qs = form.getAll("step_q").map(String);
  const hints = form.getAll("step_hint").map(String);
  return qs.map((q, i) => ({ q: q.slice(0, 400), hint: (hints[i] ?? "").slice(0, 600) }));
}

export async function saveTemplateAction(id: number | null, _prev: TemplateFormState, form: FormData): Promise<TemplateFormState> {
  const user = await assertUser("editor");
  const drafts = readSteps(form);
  const categoryIds = form
    .getAll("category")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 200);
  const fail = (error: string): TemplateFormState => ({ error, fields: { name: String(form.get("name") ?? "").slice(0, 200) }, steps: drafts, categoryIds });

  const name = z.string().trim().min(1, "Give the checklist a name.").max(80, "Keep the name under 80 characters.").safeParse(form.get("name") ?? "");
  if (!name.success) return fail(name.error.issues[0].message);
  const Step = z.object({ q: z.string().trim().max(200, "Keep each question under 200 characters."), hint: z.string().trim().max(300, "Keep each hint under 300 characters.") });
  const steps: TemplateStep[] = [];
  for (const d of drafts) {
    const s = Step.safeParse(d);
    if (!s.success) return fail(s.error.issues[0].message);
    if (!s.data.q) continue; // blank rows are dropped
    steps.push(s.data.hint ? { q: s.data.q, hint: s.data.hint } : { q: s.data.q });
  }
  if (!steps.length) return fail("Add at least one step.");
  if (steps.length > MAX_STEPS) return fail(`A checklist can have up to ${MAX_STEPS} steps.`);
  if (categoryIds.length) {
    const found = await db.select({ id: category.id }).from(category).where(inArray(category.id, categoryIds));
    if (found.length !== new Set(categoryIds).size) return fail("A category you picked no longer exists.");
  }
  if (id !== null && !(await db.query.testTemplate.findFirst({ where: eq(testTemplate.id, id) }))) return fail("That checklist no longer exists.");

  // One transaction: the checklist and the categories that use it change together.
  const savedId = sqlite.transaction(() => {
    const now = new Date();
    const tid =
      id === null
        ? db.insert(testTemplate).values({ name: name.data, steps: JSON.stringify(steps), createdBy: user.id }).returning({ id: testTemplate.id }).get().id
        : (db.update(testTemplate).set({ name: name.data, steps: JSON.stringify(steps), updatedAt: now }).where(eq(testTemplate.id, id)).run(), id);
    db.update(category).set({ testTemplateId: null }).where(eq(category.testTemplateId, tid)).run();
    if (categoryIds.length) db.update(category).set({ testTemplateId: tid }).where(inArray(category.id, categoryIds)).run();
    return tid;
  })();

  await audit(id === null ? "template.created" : "template.updated", { userId: user.id, actor: user.username, target: name.data, detail: { steps: steps.length, categories: categoryIds.length } });
  revalidatePath("/testing");
  redirect(`/testing/checklists?saved=${savedId}`);
}

export async function deleteTemplateAction(id: number) {
  const user = await assertUser("owner");
  const t = await db.query.testTemplate.findFirst({ where: eq(testTemplate.id, id) });
  if (!t) redirect("/testing/checklists");
  // Past runs keep their own copy of the steps, so deleting the checklist loses no history.
  await db.delete(testTemplate).where(eq(testTemplate.id, id));
  await audit("template.deleted", { userId: user.id, actor: user.username, target: t.name });
  revalidatePath("/testing");
  redirect("/testing/checklists");
}

/* ───────────── Test runs ───────────── */

async function itemFor(tag: string) {
  const row = await getItemByTag(tag);
  if (!row) redirect("/testing");
  return row.item;
}

/** Starts a run with the item's checklist (or another one picked on the start screen). */
export async function startRunAction(tag: string, form: FormData) {
  const user = await assertUser("editor");
  const it = await itemFor(tag);
  const picked = Id.safeParse(form.get("templateId"));
  const tpl = picked.success
    ? await db.query.testTemplate.findFirst({ where: eq(testTemplate.id, picked.data) }).then((t) => (t ? { id: t.id, name: t.name, steps: parseSteps(t.steps) } : null))
    : await templateForItem(it);
  if (!tpl || !tpl.steps.length) redirect(`/items/${tag}/test?error=nochecklist`);

  const started = sqlite.transaction(() => {
    // Only one open run per item: starting again resumes it.
    const open = db.select({ id: testRun.id }).from(testRun).where(and(eq(testRun.itemId, it.id), isNull(testRun.finishedAt))).get();
    if (open) return false;
    db.insert(testRun).values({ itemId: it.id, templateId: tpl.id, templateName: tpl.name, steps: JSON.stringify(startSteps(tpl.steps)), userId: user.id }).run();
    if (it.status === "received") db.update(item).set({ status: "testing", updatedAt: new Date() }).where(eq(item.id, it.id)).run();
    return true;
  })();
  if (started) await logEvent(it.id, "test_started", `Test started: ${tpl.name}`, user.id);
  revalidatePath("/testing");
  redirect(`/items/${tag}/test`);
}

const Answer = z.object({
  index: z.coerce.number().int().min(0).max(MAX_STEPS - 1),
  result: z.enum(["pass", "fail", "skip"]).nullable(),
  note: z.string().max(500).transform((s) => s.trim()),
});

/** Saves one answer, so a run can be picked up again on another device. */
export async function answerStepAction(runId: number, input: { index: number; result: "pass" | "fail" | "skip" | null; note: string }) {
  await assertUser("editor");
  const a = Answer.safeParse(input);
  if (!a.success || !Number.isSafeInteger(runId) || runId < 1) return { error: "That answer couldn't be saved." };
  return sqlite.transaction(() => {
    const run = db.select().from(testRun).where(eq(testRun.id, runId)).get();
    if (!run || run.finishedAt) return { error: "This test was already finished." };
    const steps = parseRunSteps(run.steps);
    if (a.data.index >= steps.length) return { error: "That step doesn't exist." };
    const next = steps.map((s, i) => (i === a.data.index ? { ...s, result: a.data.result, note: a.data.note || undefined } : s));
    db.update(testRun).set({ steps: JSON.stringify(next) }).where(eq(testRun.id, runId)).run();
    return { ok: true as const };
  })();
}

const Finish = z.object({
  notes: z.string().max(4000).transform((s) => s.trim() || null),
  status: z.enum(ITEM_STATUSES),
});
const NEXT_STATUSES = ["in_stock", "for_parts", "testing", "scrapped"] as const;

export async function finishRunAction(tag: string, runId: number, form: FormData) {
  const user = await assertUser("editor");
  const it = await itemFor(tag);
  const f = Finish.safeParse({ notes: form.get("notes") ?? "", status: form.get("status") });
  if (!f.success || !(NEXT_STATUSES as readonly string[]).includes(f.data.status)) redirect(`/items/${tag}/test`);

  const done = sqlite.transaction(() => {
    const run = db.select().from(testRun).where(and(eq(testRun.id, runId), eq(testRun.itemId, it.id))).get();
    if (!run || run.finishedAt) return null;
    const steps = parseRunSteps(run.steps);
    const result = runOutcome(steps);
    db.update(testRun).set({ result, notes: f.data.notes, finishedAt: new Date() }).where(eq(testRun.id, runId)).run();
    db.update(item).set({ testResult: result, status: f.data.status, updatedAt: new Date() }).where(eq(item.id, it.id)).run();
    return { result, counts: runCounts(steps), name: run.templateName };
  })();
  if (done) {
    const c = done.counts;
    const tally = [c.pass && `${c.pass} passed`, c.fail && `${c.fail} failed`, c.skip && `${c.skip} skipped`].filter(Boolean).join(", ");
    await logEvent(it.id, "tested", `Tested: ${TEST[done.result]?.label}${tally ? ` (${tally})` : ""}`, user.id, { runId });
    if (it.status !== f.data.status) await logEvent(it.id, "status", `Status: ${STATUS[it.status]?.label} → ${STATUS[f.data.status]?.label}`, user.id);
  }
  revalidatePath("/testing");
  revalidatePath(`/items/${tag}`);
  redirect(`/items/${tag}?tested=1`);
}

export async function cancelRunAction(tag: string, runId: number) {
  const user = await assertUser("editor");
  const it = await itemFor(tag);
  const gone = await db
    .delete(testRun)
    .where(and(eq(testRun.id, runId), eq(testRun.itemId, it.id), isNull(testRun.finishedAt)))
    .returning({ id: testRun.id });
  if (gone.length) await logEvent(it.id, "test_cancelled", "Test abandoned", user.id);
  revalidatePath("/testing");
  redirect(`/items/${tag}`);
}

/** For items with no checklist: record the result straight away. */
export async function quickResultAction(tag: string, form: FormData) {
  const user = await assertUser("editor");
  const it = await itemFor(tag);
  const r = z.enum(TEST_RESULTS).exclude(["untested"]).safeParse(form.get("result"));
  const s = z.enum(NEXT_STATUSES).safeParse(form.get("status"));
  if (!r.success || !s.success) redirect(`/items/${tag}/test`);
  await db.update(item).set({ testResult: r.data, status: s.data, updatedAt: new Date() }).where(eq(item.id, it.id));
  await logEvent(it.id, "tested", `Tested: ${TEST[r.data]?.label} (no checklist)`, user.id);
  if (it.status !== s.data) await logEvent(it.id, "status", `Status: ${STATUS[it.status]?.label} → ${STATUS[s.data]?.label}`, user.id);
  revalidatePath("/testing");
  redirect(`/items/${tag}?tested=1`);
}

/* ───────────── Models ───────────── */

export type PartDraft = { name: string; kind: string; categoryId: string; value: string };
export type ModelFormState = { error?: string; fields?: Record<string, string>; parts?: PartDraft[] } | undefined;

function readParts(form: FormData): PartDraft[] {
  const names = form.getAll("part_name").map(String);
  const kinds = form.getAll("part_kind").map(String);
  const cats = form.getAll("part_category").map(String);
  const vals = form.getAll("part_value").map(String);
  return names.map((name, i) => ({ name: name.slice(0, 200), kind: kinds[i] === "ic" ? "ic" : "part", categoryId: cats[i] ?? "", value: (vals[i] ?? "").slice(0, 20) }));
}

const opt = (max: number, msg: string) => z.string().trim().max(max, msg).transform((s) => s || null);
const ModelInput = z.object({
  brand: opt(60, "Keep the brand under 60 characters."),
  name: z.string().trim().min(1, "Give the model a name.").max(80, "Keep the name under 80 characters."),
  modelNumber: opt(40, "Keep the model number under 40 characters."),
  notes: opt(4000, "Notes are too long."),
  categoryId: z.union([z.literal(""), Id]).transform((v) => (v === "" ? null : v)),
  testTemplateId: z.union([z.literal(""), Id]).transform((v) => (v === "" ? null : v)),
});

export async function saveModelAction(id: number | null, _prev: ModelFormState, form: FormData): Promise<ModelFormState> {
  const user = await assertUser("editor");
  const drafts = readParts(form);
  const fields: Record<string, string> = {};
  for (const k of ["brand", "name", "modelNumber", "notes", "categoryId", "testTemplateId"]) fields[k] = String(form.get(k) ?? "").slice(0, 4000);
  const fail = (error: string): ModelFormState => ({ error, fields, parts: drafts });

  const m = ModelInput.safeParse(fields);
  if (!m.success) return fail(m.error.issues[0].message);
  const parts = [];
  for (const d of drafts) {
    const nm = d.name.trim();
    if (!nm) continue;
    if (nm.length > 120) return fail("Keep each part name under 120 characters.");
    const valueCents = d.value.trim() ? parseMoney(d.value) : 0;
    if (valueCents === null) return fail(`The value for "${nm}" should look like 12.50.`);
    const cat = d.categoryId ? Number(d.categoryId) : null;
    if (cat !== null && !(Number.isInteger(cat) && cat > 0)) return fail("Pick a category from the list.");
    parts.push({ name: nm, kind: d.kind === "ic" ? "ic" : "part", categoryId: cat, valueCents });
  }
  if (parts.length > 40) return fail("A model can suggest up to 40 parts.");
  const catIds = [...new Set([m.data.categoryId, ...parts.map((p) => p.categoryId)].filter((x): x is number => x !== null))];
  if (catIds.length && (await db.select({ id: category.id }).from(category).where(inArray(category.id, catIds))).length !== catIds.length) return fail("A category you picked no longer exists.");
  if (m.data.testTemplateId && !(await db.query.testTemplate.findFirst({ where: eq(testTemplate.id, m.data.testTemplateId) }))) return fail("That checklist no longer exists.");
  if (id !== null && !(await db.query.model.findFirst({ where: eq(model.id, id) }))) return fail("That model no longer exists.");

  const values = { ...m.data, parts: JSON.stringify(parts) };
  if (id === null) await db.insert(model).values(values);
  else await db.update(model).set({ ...values, updatedAt: new Date() }).where(eq(model.id, id));
  await audit(id === null ? "model.created" : "model.updated", { userId: user.id, actor: user.username, target: [m.data.brand, m.data.name].filter(Boolean).join(" "), detail: { parts: parts.length } });
  revalidatePath("/models");
  redirect("/models");
}

export async function deleteModelAction(id: number) {
  const user = await assertUser("owner");
  const m = await db.query.model.findFirst({ where: eq(model.id, id) });
  if (!m) redirect("/models");
  // Items keep their own name, brand and model text; only the link is cleared.
  await db.delete(model).where(eq(model.id, id));
  await audit("model.deleted", { userId: user.id, actor: user.username, target: [m.brand, m.name].filter(Boolean).join(" ") });
  revalidatePath("/models");
  redirect("/models");
}
