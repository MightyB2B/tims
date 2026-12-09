import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { category, item, model, testRun, testTemplate } from "@/db/schema";
import { parseParts, parseRunSteps, parseSteps, pickTemplateId } from "@/lib/testing";

/* ───────── checklists ───────── */

export async function listTemplates() {
  const rows = await db.select().from(testTemplate).orderBy(asc(testTemplate.name));
  const cats = await db.select({ id: category.id, name: category.name, templateId: category.testTemplateId }).from(category);
  const models = await db.select({ id: model.id, name: model.name, brand: model.brand, templateId: model.testTemplateId }).from(model);
  return rows.map((t) => ({
    ...t,
    stepCount: parseSteps(t.steps).length,
    categories: cats.filter((c) => c.templateId === t.id),
    models: models.filter((m) => m.templateId === t.id),
  }));
}

export async function getTemplate(id: number) {
  const t = await db.query.testTemplate.findFirst({ where: eq(testTemplate.id, id) });
  if (!t) return null;
  const cats = await db.select({ id: category.id }).from(category).where(eq(category.testTemplateId, id));
  return { ...t, steps: parseSteps(t.steps), categoryIds: cats.map((c) => c.id) };
}

/** The checklist an item should use: its Model's, else its category's. */
export async function templateForItem(it: { modelId: number | null; categoryId: number | null }) {
  const m = it.modelId ? await db.query.model.findFirst({ where: eq(model.id, it.modelId), columns: { testTemplateId: true } }) : null;
  const c = it.categoryId ? await db.query.category.findFirst({ where: eq(category.id, it.categoryId), columns: { testTemplateId: true } }) : null;
  const id = pickTemplateId(m?.testTemplateId, c?.testTemplateId);
  if (!id) return null;
  const t = await db.query.testTemplate.findFirst({ where: eq(testTemplate.id, id) });
  return t ? { id: t.id, name: t.name, steps: parseSteps(t.steps), source: m?.testTemplateId ? ("model" as const) : ("category" as const) } : null;
}

/* ───────── models ───────── */

export async function listModels() {
  const rows = await db
    .select({ model, categoryName: category.name, art: category.art, templateName: testTemplate.name })
    .from(model)
    .leftJoin(category, eq(model.categoryId, category.id))
    .leftJoin(testTemplate, eq(model.testTemplateId, testTemplate.id))
    .orderBy(asc(model.brand), asc(model.name));
  const counts = await db.select({ modelId: item.modelId, n: sql<number>`count(*)` }).from(item).where(sql`${item.modelId} is not null`).groupBy(item.modelId);
  const n = new Map(counts.map((c) => [c.modelId, Number(c.n)]));
  return rows.map((r) => ({ ...r, parts: parseParts(r.model.parts), items: n.get(r.model.id) ?? 0 }));
}

export async function getModel(id: number) {
  const m = await db.query.model.findFirst({ where: eq(model.id, id) });
  return m ? { ...m, parts: parseParts(m.parts) } : null;
}

export async function modelOptions() {
  return db.select({ id: model.id, brand: model.brand, name: model.name, modelNumber: model.modelNumber, categoryId: model.categoryId }).from(model).orderBy(asc(model.brand), asc(model.name));
}

export const modelLabel = (m: { brand: string | null; name: string; modelNumber?: string | null }) =>
  [m.brand, m.name, m.modelNumber ? `(${m.modelNumber})` : null].filter(Boolean).join(" ");

/* ───────── runs ───────── */

export async function openRun(itemId: number) {
  const r = await db.query.testRun.findFirst({ where: and(eq(testRun.itemId, itemId), isNull(testRun.finishedAt)), orderBy: desc(testRun.startedAt) });
  return r ? { ...r, steps: parseRunSteps(r.steps) } : null;
}

export async function itemRuns(itemId: number, limit = 10) {
  const rows = await db.select().from(testRun).where(eq(testRun.itemId, itemId)).orderBy(desc(testRun.startedAt), desc(testRun.id)).limit(limit);
  return rows.map((r) => ({ ...r, steps: parseRunSteps(r.steps) }));
}

/** Items waiting on the bench, oldest first, with the checklist each will use and any run in progress. */
export async function testingQueue(limit = 200) {
  const rows = await db
    .select({
      id: item.id,
      tag: item.tag,
      name: item.name,
      status: item.status,
      costCents: item.costCents,
      coverPhotoId: item.coverPhotoId,
      createdAt: item.createdAt,
      modelId: item.modelId,
      categoryId: item.categoryId,
      art: category.art,
      catTemplate: category.testTemplateId,
      modelTemplate: model.testTemplateId,
    })
    .from(item)
    .leftJoin(category, eq(item.categoryId, category.id))
    .leftJoin(model, eq(item.modelId, model.id))
    .where(inArray(item.status, ["received", "testing"]))
    .orderBy(asc(item.createdAt), asc(item.id))
    .limit(limit);
  if (!rows.length) return [];
  const names = new Map((await db.select({ id: testTemplate.id, name: testTemplate.name }).from(testTemplate)).map((t) => [t.id, t.name]));
  const open = await db
    .select({ itemId: testRun.itemId, steps: testRun.steps })
    .from(testRun)
    .where(and(inArray(testRun.itemId, rows.map((r) => r.id)), isNull(testRun.finishedAt)));
  const progress = new Map(
    open.map((o) => {
      const s = parseRunSteps(o.steps);
      return [o.itemId, { done: s.filter((x) => x.result).length, total: s.length }];
    }),
  );
  const now = Date.now();
  return rows.map((r) => {
    const tid = pickTemplateId(r.modelTemplate, r.catTemplate);
    const waitingDays = Math.max(0, Math.floor((now - new Date(r.createdAt).getTime()) / 86_400_000));
    return { ...r, templateName: tid ? (names.get(tid) ?? null) : null, run: progress.get(r.id) ?? null, waitingDays };
  });
}

export async function recentRuns(limit = 12) {
  return db
    .select({ id: testRun.id, result: testRun.result, finishedAt: testRun.finishedAt, templateName: testRun.templateName, tag: item.tag, name: item.name, coverPhotoId: item.coverPhotoId, art: category.art })
    .from(testRun)
    .innerJoin(item, eq(testRun.itemId, item.id))
    .leftJoin(category, eq(item.categoryId, category.id))
    .where(sql`${testRun.finishedAt} is not null`)
    .orderBy(desc(testRun.finishedAt))
    .limit(limit);
}
