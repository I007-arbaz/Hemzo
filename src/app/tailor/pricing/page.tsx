"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import type { Meta } from "@/lib/types";
import { fromPaise, rupees, toPaise } from "@/lib/format";
import { ImageUpload } from "@/components/ImageUpload";
import { useApp } from "@/components/providers";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Toggle } from "@/components/ui";

type Rule = { field: string; minCm: string; amount: string };
type GarmentRow = { on: boolean; base: string; days: string; rules: Rule[] };
type Fabric = { id: number; name: string; photoUrl: string | null; pricePerMeterPaise: number; inStock: boolean; metersPerGarment: Record<string, number>; extraMetersLarge: number };

type PricingResponse = { prices: any[]; addons: any[]; fabrics: Fabric[]; alterations: any[] };
const PATH = "/tailor/pricing";

export default function PricingPage() {
  const { meta } = useApp();
  // Wait for a fresh copy (not a cached one) before seeding the editable form.
  const q = useApi<PricingResponse>(PATH, { refetchOnMount: "always" });
  if (!meta || !q.data || !q.isFetchedAfterMount) return <Spinner />;
  return <PricingForm meta={meta} initial={q.data} fabrics={q.data.fabrics} />;
}

const priceMap = (items: { code: string }[], saved: { code: string; pricePaise: number }[]) =>
  Object.fromEntries(items.map((a) => { const x = saved.find((y) => y.code === a.code); return [a.code, { on: !!x, price: fromPaise(x?.pricePaise) }]; }));

/** `initial` seeds the form once; `fabrics` stays live (fabric edits save on their own). */
function PricingForm({ meta, initial, fabrics }: { meta: Meta; initial: PricingResponse; fabrics: Fabric[] }) {
  const { t, L } = useApp();
  const qc = useQueryClient();
  const [rows, setRows] = useState<Record<string, GarmentRow>>(() => Object.fromEntries(meta.garments.map((g) => {
    const p = initial.prices.find((x) => x.garment === g.code);
    return [g.code, { on: !!p && p.active, base: fromPaise(p?.basePricePaise), days: String(p?.turnaroundDays ?? 7),
      rules: (p?.surchargeRules ?? []).map((s: any) => ({ field: s.field, minCm: String(s.minCm), amount: fromPaise(s.amountPaise) })) }];
  })));
  const [addons, setAddons] = useState<Record<string, { on: boolean; price: string }>>(() => priceMap(meta.addons, initial.addons));
  const [alts, setAlts] = useState<Record<string, { on: boolean; price: string }>>(() => priceMap(meta.alterationTypes, initial.alterations));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const reloadFabrics = () => qc.invalidateQueries({ queryKey: [PATH] });

  const setRow = (g: string, patch: Partial<GarmentRow>) => setRows({ ...rows, [g]: { ...rows[g]!, ...patch } });

  async function save() {
    setSaving(true); setMsg(null);
    try {
      await api(PATH, { method: "PUT", body: {
        prices: Object.entries(rows!).filter(([, r]) => r.base).map(([garment, r]) => ({
          garment, basePricePaise: toPaise(r.base), turnaroundDays: Number(r.days) || 7, active: r.on,
          surchargeRules: r.rules.filter((x) => x.field && x.minCm && x.amount).map((x) => ({ field: x.field, minCm: Number(x.minCm), amountPaise: toPaise(x.amount) })),
        })),
        addons: Object.entries(addons).filter(([, a]) => a.on && a.price).map(([code, a]) => ({ code, pricePaise: toPaise(a.price) })),
        alterations: Object.entries(alts).filter(([, a]) => a.on && a.price).map(([code, a]) => ({ code, pricePaise: toPaise(a.price) })),
      } });
      setMsg({ tone: "success", text: `${t("save")} ✓` });
    } catch (e: any) { setMsg({ tone: "error", text: e.message }); } finally { setSaving(false); }
  }

  return (
    <>
      <PageHeader title={t("priceList")} sub={`${t("platformFee")} ${meta.rules.platformFeePercent}% — ${t("allIn")}`} />
      <div className="space-y-6">
        <Card>
          <h2 className="mb-4 font-semibold">{t("garmentPrices")}</h2>
          <div className="space-y-4">
            {meta.garments.map((g) => {
              const r = rows[g.code]!;
              return (
                <div key={g.code} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-28 pb-2.5"><Toggle checked={r.on} onChange={(v) => setRow(g.code, { on: v })} label={<b>{L(g)}</b>} /></div>
                    <Field label={t("basePrice")} className="w-36"><Input type="number" min={0} value={r.base} onChange={(e) => setRow(g.code, { base: e.target.value, on: r.on || !!e.target.value })} /></Field>
                    <Field label={`${t("turnaround")} (${t("days")})`} className="w-32"><Input type="number" min={1} value={r.days} onChange={(e) => setRow(g.code, { days: e.target.value })} /></Field>
                    <Button size="sm" variant="ghost" onClick={() => setRow(g.code, { rules: [...r.rules, { field: g.needs.includes("chest") ? "chest" : "waist", minCm: "", amount: "" }] })}>+ {t("addRule")}</Button>
                  </div>
                  {r.rules.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-dashed border-line pt-3">
                      <p className="text-xs text-muted">{t("surchargeHint")}</p>
                      {r.rules.map((rule, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                          <span>{t("ifField")}</span>
                          <Select className="w-40" value={rule.field} onChange={(e) => setRow(g.code, { rules: r.rules.map((x, j) => j === i ? { ...x, field: e.target.value } : x) })}>
                            {meta.measurementFields.filter((f) => g.needs.includes(f.key)).map((f) => <option key={f.key} value={f.key}>{L(f)}</option>)}
                          </Select>
                          <span>{t("atLeast")}</span>
                          <Input className="w-24" type="number" value={rule.minCm} onChange={(e) => setRow(g.code, { rules: r.rules.map((x, j) => j === i ? { ...x, minCm: e.target.value } : x) })} />
                          <span>{t("charge")}</span>
                          <Input className="w-24" type="number" value={rule.amount} onChange={(e) => setRow(g.code, { rules: r.rules.map((x, j) => j === i ? { ...x, amount: e.target.value } : x) })} />
                          <button className="px-2 text-thread" onClick={() => setRow(g.code, { rules: r.rules.filter((_, j) => j !== i) })}>×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        <div className="grid gap-6 md:grid-cols-2">
          <PriceToggles title={t("addonPrices")} items={meta.addons} state={addons} setState={setAddons} />
          <PriceToggles title={t("alterationPrices")} items={meta.alterationTypes} state={alts} setState={setAlts} />
        </div>

        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="sticky bottom-0 z-10 border-t border-line bg-paper/95 py-4 backdrop-blur"><Button onClick={save} loading={saving}>{t("save")} {t("priceList")}</Button></div>

        <FabricCatalog fabrics={fabrics} reload={reloadFabrics} />
      </div>
    </>
  );
}

function PriceToggles({ title, items, state, setState }: { title: string; items: { code: string; en: string; hi: string }[]; state: Record<string, { on: boolean; price: string }>; setState: (s: Record<string, { on: boolean; price: string }>) => void }) {
  const { L } = useApp();
  return (
    <Card>
      <h2 className="mb-3 font-semibold">{title}</h2>
      <div className="space-y-2">
        {items.map((a) => {
          const s = state[a.code] ?? { on: false, price: "" };
          return (
            <div key={a.code} className="flex items-center justify-between gap-3">
              <Toggle checked={s.on} onChange={(v) => setState({ ...state, [a.code]: { ...s, on: v } })} label={L(a)} />
              <Input className="w-28" type="number" placeholder="₹" value={s.price} onChange={(e) => setState({ ...state, [a.code]: { on: s.on || !!e.target.value, price: e.target.value } })} />
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function FabricCatalog({ fabrics, reload }: { fabrics: Fabric[]; reload: () => Promise<void> }) {
  const { t, L, meta } = useApp();
  const blank = { name: "", photo: [] as string[], price: "", meters: {} as Record<string, string>, extra: "0.5" };
  const [form, setForm] = useState<typeof blank | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const visible = fabrics.filter((f) => Object.keys(f.metersPerGarment).length);

  async function add() {
    setBusy(true); setErr(null);
    try {
      await api("/tailor/fabrics", { body: {
        name: form!.name, photoUrl: form!.photo[0] ?? null, pricePerMeterPaise: toPaise(form!.price), inStock: true, extraMetersLarge: Number(form!.extra) || 0,
        metersPerGarment: Object.fromEntries(Object.entries(form!.meters).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])),
      } });
      setForm(null);
      await reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{t("fabricCatalog")} <span className="font-normal text-muted">({t("optional")})</span></h2>
        {!form && <Button size="sm" variant="secondary" onClick={() => setForm(blank)}>+ {t("addFabric")}</Button>}
      </div>
      {form && (
        <div className="mb-4 space-y-3 rounded-xl border border-line bg-paper-2/40 p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_160px_160px]">
            <Field label={t("fabricName")}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={t("pricePerMeter")}><Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
            <Field label={t("extraLarge")}><Input type="number" step="0.1" value={form.extra} onChange={(e) => setForm({ ...form, extra: e.target.value })} /></Field>
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink-soft">{t("metersPerGarment")}</span>
            <div className="flex flex-wrap gap-3">
              {meta?.garments.map((g) => (
                <label key={g.code} className="flex items-center gap-2 text-sm">{L(g)}<Input className="w-20" type="number" step="0.1" value={form.meters[g.code] ?? ""} onChange={(e) => setForm({ ...form, meters: { ...form.meters, [g.code]: e.target.value } })} /></label>
              ))}
            </div>
          </div>
          <ImageUpload value={form.photo} onChange={(p) => setForm({ ...form, photo: p })} />
          {err && <Alert tone="error">{err}</Alert>}
          <div className="flex gap-2"><Button onClick={add} loading={busy} disabled={!form.name || !form.price}>{t("add")}</Button><Button variant="ghost" onClick={() => setForm(null)}>{t("cancel")}</Button></div>
        </div>
      )}
      {!visible.length ? <p className="text-sm text-muted">{t("none")}</p> : (
        <div className="divide-y divide-line">
          {visible.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center gap-3 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.photoUrl ? <img src={f.photoUrl} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <div className="h-12 w-12 rounded-lg bg-paper-2" />}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{f.name} {!f.inStock && <Badge tone="bad">{t("outOfStock")}</Badge>}</p>
                <p className="text-xs text-muted">{rupees(f.pricePerMeterPaise)}{t("perMeter")} · {Object.entries(f.metersPerGarment).map(([g, m]) => `${L(meta?.garments.find((x) => x.code === g))} ${m}m`).join(", ")}</p>
              </div>
              <Toggle checked={f.inStock} onChange={async (v) => { await api(`/tailor/fabrics/${f.id}`, { method: "PUT", body: { inStock: v } }); reload(); }} label={t("inStock")} />
              <Button size="sm" variant="ghost" className="text-thread" onClick={async () => { await api(`/tailor/fabrics/${f.id}`, { method: "DELETE" }); reload(); }}>{t("delete")}</Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
