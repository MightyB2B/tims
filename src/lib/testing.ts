// Pure rules for test checklists, test runs and part-outs. No database here, so it's easy to test.

import { splitByWeight } from "./landed-cost";

export type StepResult = "pass" | "fail" | "skip";
export type TemplateStep = { q: string; hint?: string };
export type RunStep = TemplateStep & { result: StepResult | null; note?: string };
export type TestOutcome = "untested" | "working" | "partial" | "dead";

export const MAX_STEPS = 60;
export const MAX_PARTS = 40;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Reads stored template steps defensively: junk entries are dropped, never thrown. */
export function parseSteps(json: string | null | undefined): TemplateStep[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out: TemplateStep[] = [];
  for (const s of raw.slice(0, MAX_STEPS)) {
    if (!s || typeof s !== "object") continue;
    const q = str((s as Record<string, unknown>).q, 200);
    if (!q) continue;
    const hint = str((s as Record<string, unknown>).hint, 300);
    out.push(hint ? { q, hint } : { q });
  }
  return out;
}

/** Reads a run's stored steps and answers. */
export function parseRunSteps(json: string | null | undefined): RunStep[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_STEPS).flatMap((s): RunStep[] => {
    if (!s || typeof s !== "object") return [];
    const r = s as Record<string, unknown>;
    const q = str(r.q, 200);
    if (!q) return [];
    const result = r.result === "pass" || r.result === "fail" || r.result === "skip" ? r.result : null;
    const hint = str(r.hint, 300);
    const note = str(r.note, 500);
    return [{ q, ...(hint ? { hint } : {}), result, ...(note ? { note } : {}) }];
  });
}

/** A fresh run: the template's steps, unanswered. */
export function startSteps(steps: TemplateStep[]): RunStep[] {
  return steps.map((s) => ({ ...s, result: null }));
}

/**
 * The result a run points to. Skipped steps don't count.
 * Every counted step passed → working; every one failed → dead; a mix → partial;
 * nothing answered except skips → untested.
 */
export function runOutcome(steps: { result: StepResult | null }[]): TestOutcome {
  const pass = steps.filter((s) => s.result === "pass").length;
  const fail = steps.filter((s) => s.result === "fail").length;
  if (pass + fail === 0) return "untested";
  if (fail === 0) return "working";
  if (pass === 0) return "dead";
  return "partial";
}

export function runCounts(steps: { result: StepResult | null }[]) {
  return {
    pass: steps.filter((s) => s.result === "pass").length,
    fail: steps.filter((s) => s.result === "fail").length,
    skip: steps.filter((s) => s.result === "skip").length,
    open: steps.filter((s) => s.result === null).length,
  };
}

/** Where an item usually goes after a test with this result. Dead items become parts donors. */
export function suggestedStatus(outcome: TestOutcome): "in_stock" | "for_parts" | "testing" {
  if (outcome === "dead") return "for_parts";
  if (outcome === "untested") return "testing";
  return "in_stock";
}

/** The Model's checklist wins; otherwise the category's; otherwise none. */
export function pickTemplateId(modelTemplateId: number | null | undefined, categoryTemplateId: number | null | undefined): number | null {
  return modelTemplateId ?? categoryTemplateId ?? null;
}

/* ───────────── Part-out ───────────── */

export type PartKind = "part" | "ic";
export type PartSuggestion = { name: string; kind: PartKind; categoryId: number | null; valueCents: number };

/** Reads a Model's stored part template defensively. */
export function parseParts(json: string | null | undefined): PartSuggestion[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_PARTS).flatMap((p): PartSuggestion[] => {
    if (!p || typeof p !== "object") return [];
    const r = p as Record<string, unknown>;
    const name = str(r.name, 120);
    if (!name) return [];
    const cat = Number(r.categoryId);
    const val = Number(r.valueCents);
    return [
      {
        name,
        kind: r.kind === "ic" ? "ic" : "part",
        categoryId: Number.isInteger(cat) && cat > 0 ? cat : null,
        valueCents: Number.isInteger(val) && val > 0 ? Math.min(val, 100_000_00) : 0,
      },
    ];
  });
}

/**
 * Splits the parent's cost that isn't already carried by earlier pulled parts across the new
 * parts, in proportion to their rough values (equally if no values are given). Always adds up
 * exactly to the unallocated amount.
 */
export function partOutCosts(parentCostCents: number, alreadyAllocatedCents: number, valuesCents: number[]): { pool: number; costs: number[] } {
  const pool = Math.max(0, Math.round(parentCostCents) - Math.max(0, Math.round(alreadyAllocatedCents)));
  return { pool, costs: splitByWeight(pool, valuesCents) };
}
