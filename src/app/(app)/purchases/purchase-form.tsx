"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert, Button, ButtonLink, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { CARRIER_LABEL, detectCarrier, normalizeTracking, TRACKING_RE } from "@/lib/carriers/detect";
import { LINE_KIND, MARKETPLACE, money, parseMoney } from "@/lib/labels";
import { allocateExtras } from "@/lib/landed-cost";
import type { LineDraft, PurchaseFormState } from "./actions";

type Opt = { id: number; label: string };

const blank = (key: number): LineDraft & { key: number } => ({ key, id: "", description: "", kind: "stock", categoryId: "", qty: "1", price: "" });

export function PurchaseForm({
  action,
  categories,
  initial,
  initialLines,
  cancelHref,
  submitLabel,
}: {
  action: (prev: PurchaseFormState, form: FormData) => Promise<PurchaseFormState>;
  categories: Opt[];
  initial: Record<string, string>;
  initialLines: LineDraft[];
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = { ...initial, ...(state?.fields ?? {}) };
  // Keys are numbered per form (not module-wide), so the server and browser render the same ids.
  const [lines, setLines] = useState(() => (initialLines.length ? initialLines.map((l, i) => ({ ...l, key: i })) : [blank(0)]));
  const [nextKey, setNextKey] = useState(Math.max(1, initialLines.length));
  const addLine = () => {
    setLines((ls) => [...ls, blank(nextKey)]);
    setNextKey((k) => k + 1);
  };
  const [extras, setExtras] = useState({ shipping: v.shipping ?? "", fees: v.fees ?? "", tax: v.tax ?? "" });
  const [tracking, setTracking] = useState(v.tracking ?? "");

  // After a failed save the server echoes what was typed, so nothing is lost.
  const [echoed, setEchoed] = useState(state);
  if (state !== echoed) {
    setEchoed(state);
    if (state?.lines) {
      setLines(state.lines.map((l, i) => ({ ...l, key: nextKey + i })));
      setNextKey(nextKey + state.lines.length);
    }
  }

  const set = (key: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  // Live landed-cost preview, using the same split the server uses.
  const preview = useMemo(() => {
    const parsed = lines.map((l) => ({ unitPriceCents: parseMoney(l.price) ?? 0, qty: Math.max(1, Math.min(1000, Number(l.qty) || 1)) }));
    const extra = (parseMoney(extras.shipping) ?? 0) + (parseMoney(extras.fees) ?? 0) + (parseMoney(extras.tax) ?? 0);
    const shares = allocateExtras(parsed, extra);
    const goods = parsed.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);
    return { perLine: parsed.map((l, i) => (l.unitPriceCents * l.qty + shares[i]) / l.qty), goods, extra, total: goods + extra };
  }, [lines, extras]);

  const parcels = tracking
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((raw) => {
      const n = normalizeTracking(raw);
      return { raw, ok: TRACKING_RE.test(n), carrier: detectCarrier(n) };
    });

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-4">
        <Card title="Where you bought it">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Marketplace" htmlFor="marketplace">
              <Select id="marketplace" name="marketplace" defaultValue={v.marketplace ?? "ebay"}>
                {Object.entries(MARKETPLACE).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Seller" htmlFor="seller">
              <Input id="seller" name="seller" defaultValue={v.seller} maxLength={80} placeholder="retro_finds_88" autoComplete="off" />
            </Field>
            <Field label="Order number" htmlFor="orderRef" hint="The marketplace's own order or transaction number.">
              <Input id="orderRef" name="orderRef" defaultValue={v.orderRef} maxLength={80} autoComplete="off" />
            </Field>
            <Field label="Order date" htmlFor="orderedAt">
              <Input id="orderedAt" name="orderedAt" type="date" required defaultValue={v.orderedAt} />
            </Field>
          </div>
          <div className="mt-4">
            <Field label="Listing link" htmlFor="url" hint="Saved so you can find the listing again. TIMS never opens it itself.">
              <Input id="url" name="url" type="url" inputMode="url" defaultValue={v.url} maxLength={1000} placeholder="https://www.ebay.com/itm/…" />
            </Field>
          </div>
        </Card>

        <Card title="What you bought" aside={`${lines.length} ${lines.length === 1 ? "line" : "lines"}`}>
          <p className="mb-3 text-[13px] text-mute">
            &ldquo;For&rdquo; says what each line becomes when it arrives: <b className="font-medium text-ink">Stock</b> to resell, a <b className="font-medium text-ink">Repair part</b> for repair jobs, a <b className="font-medium text-ink">Tool</b> for the bench, or a <b className="font-medium text-ink">Supply</b> such as solder, which is only counted as spending.
          </p>
          <div className="grid gap-3">
            {lines.map((l, i) => {
              const locked = (l.receivedQty ?? 0) > 0;
              return (
                <fieldset key={l.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-6 sm:items-end">
                  <legend className="sr-only">Line {i + 1}</legend>
                  <input type="hidden" name="line_id" value={l.id} />
                  <input type="hidden" name="line_ticket" value={l.kind === "part" ? (l.ticket ?? "") : ""} />
                  <div className="sm:col-span-6">
                    <Field label="Description" htmlFor={`d${l.key}`} hint={l.ticket && l.kind === "part" ? <>For repair <span className="font-mono">{l.ticket}</span>. It&apos;s set aside for that job when it arrives.</> : undefined}>
                      <Input id={`d${l.key}`} name="line_description" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} maxLength={120} placeholder="Nintendo Wii, white" />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="For" htmlFor={`k${l.key}`}>
                      <Select id={`k${l.key}`} name="line_kind" value={l.kind} disabled={locked} onChange={(e) => set(l.key, { kind: e.target.value })} title={LINE_KIND[l.kind]?.becomes}>
                        {Object.entries(LINE_KIND).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </Select>
                      {/* A disabled select isn't submitted, so a received line still sends its kind. */}
                      {locked ? <input type="hidden" name="line_kind" value={l.kind} /> : null}
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Category" htmlFor={`c${l.key}`}>
                      <Select id={`c${l.key}`} name="line_category" value={l.categoryId} onChange={(e) => set(l.key, { categoryId: e.target.value })}>
                        <option value="">None</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label="Qty" htmlFor={`q${l.key}`}>
                      <Input id={`q${l.key}`} name="line_qty" type="number" inputMode="numeric" min={Math.max(1, l.receivedQty ?? 0)} max={1000} value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Price each" htmlFor={`p${l.key}`}>
                      <Input id={`p${l.key}`} name="line_price" inputMode="decimal" value={l.price} onChange={(e) => set(l.key, { price: e.target.value })} placeholder="0.00" />
                    </Field>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <span className="text-[12px] text-mute sm:hidden">Landed {money(Math.round(preview.perLine[i] ?? 0))} each</span>
                    <Button type="button" variant="ghost" className="size-11 px-0" disabled={locked || lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove line ${i + 1}`} title={locked ? "Received lines can't be removed" : "Remove line"}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                  {locked ? <p className="text-[12px] text-mute sm:col-span-6">{l.receivedQty} received already. Price changes won&apos;t change items that have been received.</p> : null}
                </fieldset>
              );
            })}
            <Button type="button" variant="secondary" onClick={addLine} disabled={lines.length >= 100}>
              <Plus className="size-4" aria-hidden /> Add a line
            </Button>
          </div>
        </Card>

        <Card title="Notes">
          <Textarea name="notes" aria-label="Notes" defaultValue={v.notes} maxLength={4000} placeholder="Condition promised in the listing, bundle details, anything to check on arrival." />
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card title="Shipping, fees and tax">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Shipping" htmlFor="shipping">
              <Input id="shipping" name="shipping" inputMode="decimal" value={extras.shipping} onChange={(e) => setExtras({ ...extras, shipping: e.target.value })} placeholder="0.00" />
            </Field>
            <Field label="Fees" htmlFor="fees">
              <Input id="fees" name="fees" inputMode="decimal" value={extras.fees} onChange={(e) => setExtras({ ...extras, fees: e.target.value })} placeholder="0.00" />
            </Field>
            <Field label="Tax" htmlFor="tax">
              <Input id="tax" name="tax" inputMode="decimal" value={extras.tax} onChange={(e) => setExtras({ ...extras, tax: e.target.value })} placeholder="0.00" />
            </Field>
          </div>
          <p className="mt-2 text-[13px] text-mute">Fees include buyer protection. All three are split across the lines by price to give each item its landed cost.</p>
          <dl className="mt-4 grid gap-1 border-t border-line pt-3 text-[14px]">
            <div className="flex justify-between">
              <dt className="text-mute">Items</dt>
              <dd className="tabular-nums">{money(preview.goods)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-mute">Shipping, fees, tax</dt>
              <dd className="tabular-nums">{money(preview.extra)}</dd>
            </div>
            <div className="flex justify-between text-[16px] font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{money(preview.total)}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Tracking">
          <Field label="Tracking numbers" htmlFor="tracking" hint="One per line. TIMS works out the carrier from the number.">
            <Textarea id="tracking" name="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} className="min-h-20 font-mono text-[14px]" spellCheck={false} autoComplete="off" placeholder="9400 1000 0000 0000 0000 00" />
          </Field>
          {parcels.length ? (
            <ul className="mt-2 grid gap-1 text-[13px]">
              {parcels.map((p, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="truncate font-mono">{p.raw}</span>
                  <span className={p.ok ? "text-mute" : "text-red"}>{p.ok ? CARRIER_LABEL[p.carrier] : "Doesn't look right"}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        {state?.error ? <Alert>{state.error}</Alert> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="flex-1">
            {pending ? "Saving…" : submitLabel}
          </Button>
          <ButtonLink href={cancelHref} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </div>
    </form>
  );
}
