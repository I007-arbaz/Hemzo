"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { DAYS } from "@/lib/i18n";
import { ImageUpload } from "@/components/ImageUpload";
import { useApp } from "@/components/providers";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from "@/components/ui";

type Profile = {
  shopName: string; about: string | null; cityId: number | null; districtId: number | null; areaId: number | null; address: string | null;
  kycType: string | null; kycNumber: string | null; upiId: string | null; bankAccount: string | null; bankIfsc: string | null;
  shopPhotoUrl: string | null; portfolio: string[]; workingDays: number[]; dailyOrderLimit: number; status: string; rejectionReason: string | null;
};

type ProfileResponse = { profile: Profile; missing: string[] };
const PATH = "/tailor/profile";

export default function TailorProfilePage() {
  // Wait for a fresh copy (not a cached one) before seeding the editable form.
  const q = useApi<ProfileResponse>(PATH, { refetchOnMount: "always" });
  if (!q.data || !q.isFetchedAfterMount) return <Spinner />;
  return <ProfileForm initial={q.data.profile} missing={q.data.missing} />;
}

function ProfileForm({ initial, missing }: { initial: Profile; missing: string[] }) {
  const { t, cities, lang } = useApp();
  const qc = useQueryClient();
  const [p, setP] = useState<Profile>(initial);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  /** Re-read the saved profile into the form (and the shared cache, e.g. the dashboard). */
  const load = async () => setP((await qc.fetchQuery<ProfileResponse>({ queryKey: [PATH], staleTime: 0 })).profile);

  const set = (patch: Partial<Profile>) => setP({ ...p, ...patch });
  const city = cities.find((c) => c.id === p.cityId);
  const district = city?.districts.find((d) => d.id === p.districtId);

  async function save() {
    setSaving(true); setMsg(null);
    try {
      const body = Object.fromEntries(Object.entries({
        shopName: p!.shopName, about: p!.about, cityId: p!.cityId, districtId: p!.districtId, areaId: p!.areaId, address: p!.address,
        kycType: p!.kycType, kycNumber: p!.kycNumber, upiId: p!.upiId || null, bankAccount: p!.bankAccount || null,
        bankIfsc: p!.bankIfsc || null, shopPhotoUrl: p!.shopPhotoUrl, portfolio: p!.portfolio, workingDays: p!.workingDays, dailyOrderLimit: p!.dailyOrderLimit,
      }).filter(([, v]) => v !== null && v !== "" && v !== undefined));
      const r = await api<{ needsReview: boolean }>(PATH, { method: "PUT", body });
      setMsg({ tone: "success", text: r.needsReview ? `${t("save")} ✓ — ${t("st_pending")}` : `${t("save")} ✓` });
      await load();
    } catch (e: any) { setMsg({ tone: "error", text: e.message }); } finally { setSaving(false); }
  }

  async function submit() {
    setSubmitting(true); setMsg(null);
    try {
      await api("/tailor/submit", { method: "POST" });
      setMsg({ tone: "success", text: t("st_pending") });
      await load();
    } catch (e: any) { setMsg({ tone: "error", text: e.message }); } finally { setSubmitting(false); }
  }

  return (
    <>
      <PageHeader title={t("shopProfile")} action={<Badge tone={p.status === "approved" ? "good" : "warn"} className="px-3 py-1 text-sm">{t(`st_${p.status}` as "st_draft")}</Badge>} />
      {p.rejectionReason && <Alert tone="error" className="mb-4">{p.rejectionReason}</Alert>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-semibold">{t("about")}</h2>
          <Field label={t("shopName")}><Input value={p.shopName} onChange={(e) => set({ shopName: e.target.value })} /></Field>
          <Field label={`${t("about")} (${t("optional")})`}><Textarea value={p.about ?? ""} onChange={(e) => set({ about: e.target.value })} /></Field>
          <Field label={t("shopPhoto")}><ImageUpload value={p.shopPhotoUrl ? [p.shopPhotoUrl] : []} onChange={(u) => set({ shopPhotoUrl: u[0] ?? null })} /></Field>
          <Field label={t("portfolio")} hint={t("portfolioHint")}><ImageUpload value={p.portfolio} onChange={(u) => set({ portfolio: u })} max={5} /></Field>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-semibold">{t("location")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("city")}><Select value={p.cityId ?? ""} onChange={(e) => set({ cityId: Number(e.target.value) || null, districtId: null, areaId: null })}>
              <option value="">—</option>{cities.map((c) => <option key={c.id} value={c.id}>{lang === "hi" && c.nameHi ? c.nameHi : c.name}</option>)}
            </Select></Field>
            <Field label={t("district")}><Select value={p.districtId ?? ""} disabled={!city} onChange={(e) => set({ districtId: Number(e.target.value) || null, areaId: null })}>
              <option value="">—</option>{city?.districts.map((d) => <option key={d.id} value={d.id}>{lang === "hi" && d.nameHi ? d.nameHi : d.name}</option>)}
            </Select></Field>
            <Field label={t("pincode")}><Select value={p.areaId ?? ""} disabled={!district} onChange={(e) => set({ areaId: Number(e.target.value) || null })}>
              <option value="">—</option>{district?.areas.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.pincode}</option>)}
            </Select></Field>
          </div>
          <Field label={t("address")} hint={t("addressPrivate")}><Textarea value={p.address ?? ""} onChange={(e) => set({ address: e.target.value })} /></Field>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-semibold">{t("kyc")} & {t("payoutDetails")}</h2>
          <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
            <Field label={t("kycType")}><Select value={p.kycType ?? ""} onChange={(e) => set({ kycType: e.target.value || null })}>
              <option value="">—</option><option value="aadhaar">{t("aadhaar")}</option><option value="pan">{t("pan")}</option>
            </Select></Field>
            <Field label={t("kycNumber")}><Input value={p.kycNumber ?? ""} onChange={(e) => set({ kycNumber: e.target.value.toUpperCase() })} /></Field>
          </div>
          <Field label={t("upi")}><Input value={p.upiId ?? ""} onChange={(e) => set({ upiId: e.target.value })} placeholder="name@upi" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("bankAccount")}><Input value={p.bankAccount ?? ""} onChange={(e) => set({ bankAccount: e.target.value })} /></Field>
            <Field label={t("ifsc")}><Input value={p.bankIfsc ?? ""} onChange={(e) => set({ bankIfsc: e.target.value.toUpperCase() })} /></Field>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-semibold">{t("workingDays")}</h2>
          <div className="flex flex-wrap gap-2">
            {DAYS[lang].map((d, i) => (
              <button key={i} type="button" onClick={() => set({ workingDays: p.workingDays.includes(i) ? p.workingDays.filter((x) => x !== i) : [...p.workingDays, i].sort() })}
                className={cx("h-11 w-14 rounded-xl border text-sm font-medium", p.workingDays.includes(i) ? "border-ink bg-ink text-paper" : "border-line bg-white")}>{d}</button>
            ))}
          </div>
          <Field label={t("dailyLimit")} className="max-w-40"><Input type="number" min={1} max={100} value={p.dailyOrderLimit} onChange={(e) => set({ dailyOrderLimit: Number(e.target.value) || 1 })} /></Field>
        </Card>
      </div>

      {msg && <Alert tone={msg.tone} className="mt-6">{msg.text}</Alert>}
      {missing.length > 0 && p.status !== "approved" && <Alert tone="warn" className="mt-4">{missing.join(" · ")}</Alert>}
      <div className="sticky bottom-0 mt-6 flex gap-2 border-t border-line bg-paper/95 py-4 backdrop-blur">
        <Button onClick={save} loading={saving}>{t("save")}</Button>
        {["draft", "rejected"].includes(p.status) && <Button variant="success" onClick={submit} loading={submitting} disabled={missing.length > 0}>{t("submitForReview")}</Button>}
      </div>
    </>
  );
}
