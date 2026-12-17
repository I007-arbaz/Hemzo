"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { keepPreviousData } from "@tanstack/react-query";
import { useApi } from "@/lib/query";
import { dateTime, rupees } from "@/lib/format";
import type { DictKey } from "@/lib/i18n";
import { useApp } from "@/components/providers";
import { Alert, Badge, Button, Card, Empty, Field, Input, PageHeader, Select, Spinner, Textarea, statusTone, cx } from "@/components/ui";

const TABS: DictKey[] = ["overview", "tailors", "allOrders", "disputes", "payouts", "locations", "flaggedChat"];

export default function AdminPage() {
  const { t } = useApp();
  const [tab, setTab] = useState<DictKey>("overview");
  return (
    <>
      <PageHeader title={t("admin")} />
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((k) => (
          <button key={k} onClick={() => setTab(k)} className={cx("-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium", tab === k ? "border-marigold text-ink" : "border-transparent text-muted hover:text-ink")}>{t(k)}</button>
        ))}
      </div>
      {tab === "overview" && <Overview />}
      {tab === "tailors" && <Tailors />}
      {tab === "allOrders" && <Orders />}
      {tab === "disputes" && <Disputes />}
      {tab === "payouts" && <Payouts />}
      {tab === "locations" && <Locations />}
      {tab === "flaggedChat" && <Flagged />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <Card><p className="text-sm text-muted">{label}</p><p className="mt-1 font-display text-2xl font-semibold">{value}</p></Card>;
}

function Overview() {
  const { t, statusLabel } = useApp();
  const { data, isPending: loading, refetch } = useApi<any>("/admin/reports");
  const reload = () => void refetch();
  const [running, setRunning] = useState(false);
  if (loading || !data) return <Spinner />;
  const paidOut = data.payouts.filter((p: any) => p.status === "released").reduce((s: number, p: any) => s + p.total, 0);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("collected")} value={rupees(data.collectedPaise)} />
        <Stat label={t("fees")} value={rupees(data.platformFeesPaise)} />
        <Stat label={t("payouts")} value={rupees(paidOut)} />
        <Stat label={t("refunded")} value={rupees(data.refundedPaise)} />
        <Stat label={t("pendingTailors")} value={data.tailors.pending} />
        <Stat label={t("tailors")} value={data.tailors.approved} />
        <Stat label={t("openDisputes")} value={data.openDisputes} />
      </div>
      <Card>
        <h2 className="mb-3 font-semibold">{t("allOrders")}</h2>
        <div className="flex flex-wrap gap-2">
          {data.ordersByStatus.map((s: any) => <Badge key={s.status} tone={statusTone(s.status)} className="px-3 py-1 text-sm">{statusLabel(s.status)}: {s.n}</Badge>)}
        </div>
      </Card>
      <Button variant="secondary" size="sm" loading={running} onClick={async () => { setRunning(true); const r = await api<any>("/admin/jobs/run", { method: "POST" }); setRunning(false); alert(`Expired: ${r.expired}, auto-confirmed: ${r.autoConfirmed}, old OTP codes deleted: ${r.otpDeleted}`); reload(); }}>
        Run expiry / auto-confirm jobs now
      </Button>
    </div>
  );
}

function Tailors() {
  const { t } = useApp();
  const [status, setStatus] = useState("pending");
  const { data, isPending: loading, refetch } = useApi<any[]>(`/admin/tailors${status ? `?status=${status}` : ""}`);
  const reload = () => void refetch();
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const action = async (id: string, a: string) => {
    setErr(null);
    try { await api(`/admin/tailors/${id}/${a}`, { body: { reason: reason || undefined } }); setReason(""); reload(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="space-y-4">
      <Select className="max-w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">{t("all")}</option>{["pending", "approved", "draft", "rejected", "suspended"].map((s) => <option key={s} value={s}>{t(`st_${s}` as DictKey)}</option>)}
      </Select>
      {err && <Alert tone="error">{err}</Alert>}
      {loading ? <Spinner /> : !data?.length ? <Empty>{t("none")}</Empty> : data.map((tl) => (
        <Card key={tl.userId}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><h3 className="font-semibold">{tl.shopName || "—"}</h3><Badge tone={tl.status === "approved" ? "good" : "warn"}>{t(`st_${tl.status}` as DictKey)}</Badge>{tl.blockedMessages > 0 && <Badge tone="bad">⚠ {tl.blockedMessages} blocked msgs</Badge>}</div>
              <p className="text-sm text-ink-soft">{tl.ownerName} · {tl.phone} · {tl.area}, {tl.city} {tl.pincode}</p>
              <p className="text-xs text-muted">★ {tl.ratingAvg.toFixed(1)} ({tl.ratingCount}) · {tl.completedOrders} {t("orders")}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setOpen(open === tl.userId ? null : tl.userId)}>{t("view")}</Button>
          </div>
          {open === tl.userId && (
            <div className="mt-4 space-y-3 border-t border-line pt-4 text-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <p><b>{t("address")}:</b> {tl.address} {tl.lat != null && <a className="underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${tl.lat},${tl.lng}`}>map ↗</a>}</p>
                <p><b>{t("kyc")}:</b> {tl.kycType} {tl.kycNumber}</p>
                <p><b>{t("upi")}:</b> {tl.upiId ?? "—"}</p>
                <p><b>{t("bankAccount")}:</b> {tl.bankAccount ?? "—"} {tl.bankIfsc}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {[tl.shopPhotoUrl, ...tl.portfolio].filter(Boolean).map((u: string, i: number) => <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-20 w-20 rounded-lg object-cover" /></a>)}
              </div>
              <Input placeholder={t("reason")} value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                {tl.status !== "approved" && tl.status !== "suspended" && <Button size="sm" variant="success" onClick={() => action(tl.userId, "approve")}>{t("approve")}</Button>}
                {tl.status === "pending" && <Button size="sm" variant="secondary" onClick={() => action(tl.userId, "reject")}>{t("reject")}</Button>}
                {tl.status === "approved" && <Button size="sm" variant="danger" onClick={() => action(tl.userId, "suspend")}>{t("suspend")}</Button>}
                {tl.status === "suspended" && <Button size="sm" variant="secondary" onClick={() => action(tl.userId, "reinstate")}>{t("reinstate")}</Button>}
              </div>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function Orders() {
  const { t, L, meta, statusLabel, lang } = useApp();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const { data, isPending: loading } = useApi<any[]>(`/admin/orders?status=${status}&q=${encodeURIComponent(q)}`, { placeholderData: keepPreviousData });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder={`${t("search")} (code / shop)`} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="max-w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t("all")}</option>
          {["requested", "accepted", "paid", "fabric_received", "stitching", "ready", "delivered", "completed", "cancelled", "refunded", "disputed", "declined", "expired"].map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </Select>
      </div>
      {loading ? <Spinner /> : !data?.length ? <Empty>{t("none")}</Empty> : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white">
          <table className="w-full text-sm">
            <thead className="bg-paper-2/60 text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">{t("order")}</th><th className="px-4 py-2">{t("tailor")}</th><th className="px-4 py-2">{t("customer")}</th><th className="px-4 py-2">{t("status")}</th><th className="px-4 py-2 text-right">{t("total")}</th><th className="px-4 py-2 text-right">{t("fees")}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.map((o) => (
                <tr key={o.id} className="hover:bg-paper/50">
                  <td className="px-4 py-2.5"><Link className="font-mono underline" href={`/admin/orders/${o.id}`}>{o.code}</Link><div className="text-xs text-muted">{L(meta?.garments.find((g) => g.code === o.garment))} · {dateTime(o.createdAt, lang)}</div></td>
                  <td className="px-4 py-2.5">{o.shopName}</td>
                  <td className="px-4 py-2.5">{o.customerPhone}</td>
                  <td className="px-4 py-2.5"><Badge tone={statusTone(o.status)}>{statusLabel(o.status, o.statusLabel)}</Badge></td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{rupees(o.totalPaise)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-muted">{rupees(o.platformFeePaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Disputes() {
  const { t, L, meta } = useApp();
  const [status, setStatus] = useState("open");
  const { data, isPending: loading, refetch } = useApi<any[]>(`/admin/disputes?status=${status}`);
  const reload = () => void refetch();
  const [note, setNote] = useState<Record<string, string>>({});
  const [refund, setRefund] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const resolve = async (id: string, outcome: string) => {
    setErr(null);
    try { await api(`/admin/disputes/${id}/resolve`, { body: { outcome, note: note[id] || outcome, refundPaise: outcome === "refund" && refund[id] ? Number(refund[id]) * 100 : undefined } }); reload(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="space-y-4">
      <Select className="max-w-40" value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open</option><option value="resolved">Resolved</option></Select>
      {err && <Alert tone="error">{err}</Alert>}
      {loading ? <Spinner /> : !data?.length ? <Empty>{t("none")}</Empty> : data.map((d) => (
        <Card key={d.id}>
          <div className="flex flex-wrap justify-between gap-2">
            <div><Link href={`/admin/orders/${d.orderId}`} className="font-mono underline">{d.orderCode}</Link> · {d.shopName} · {L(meta?.garments.find((g) => g.code === d.garment))} · {rupees(d.totalPaise)}</div>
            {d.outcome && <Badge>{d.outcome}</Badge>}
          </div>
          <p className="mt-2">{d.reason}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {d.photos.map((u: string) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-24 w-24 rounded-lg object-cover" /></a>)}
          </div>
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-muted">{t("frozenMeasurements")}</summary>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{Object.entries(d.measurements).map(([k, v]) => <span key={k}>{L(meta?.measurementFields.find((f) => f.key === k))}: <b>{String(v)}</b></span>)}</div>
          </details>
          {d.status === "open" ? (
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <Textarea placeholder={t("reason")} value={note[d.id] ?? ""} onChange={(e) => setNote({ ...note, [d.id]: e.target.value })} className="min-h-16" />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => resolve(d.id, "tailor_fix")}>{t("tailorFix")}</Button>
                <Input className="w-32" type="number" placeholder={`₹ (${t("all")})`} value={refund[d.id] ?? ""} onChange={(e) => setRefund({ ...refund, [d.id]: e.target.value })} />
                <Button size="sm" variant="danger" onClick={() => resolve(d.id, "refund")}>{t("refund")}</Button>
                <Button size="sm" variant="secondary" onClick={() => resolve(d.id, "rejected")}>{t("rejectDispute")}</Button>
              </div>
            </div>
          ) : <p className="mt-2 text-sm text-muted">{d.resolutionNote}</p>}
        </Card>
      ))}
    </div>
  );
}

function Payouts() {
  const { t, lang } = useApp();
  const [status, setStatus] = useState("");
  const { data, isPending: loading, refetch } = useApi<any[]>(`/admin/payouts?status=${status}`);
  const reload = () => void refetch();
  return (
    <div className="space-y-4">
      <Select className="max-w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">{t("all")}</option>{["released", "held", "pending", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
      </Select>
      {loading ? <Spinner /> : !data?.length ? <Empty>{t("none")}</Empty> : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white">
          <table className="w-full text-sm">
            <thead className="bg-paper-2/60 text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">{t("date")}</th><th className="px-4 py-2">{t("tailor")}</th><th className="px-4 py-2">{t("order")}</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">{t("status")}</th><th className="px-4 py-2 text-right">{t("amount")}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {data.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 text-muted">{dateTime(p.createdAt, lang)}</td>
                  <td className="px-4 py-2.5">{p.shopName}</td>
                  <td className="px-4 py-2.5"><Link className="font-mono underline" href={`/admin/orders/${p.orderId}`}>{p.orderCode}</Link></td>
                  <td className="px-4 py-2.5">{p.type}<div className="text-xs text-muted">{p.note}</div></td>
                  <td className="px-4 py-2.5"><Badge tone={p.status === "released" ? "good" : p.status === "held" ? "warn" : "neutral"}>{p.status}</Badge></td>
                  <td className={cx("px-4 py-2.5 text-right tabular-nums", p.amountPaise < 0 && "text-thread")}>{rupees(p.amountPaise)}</td>
                  <td className="px-4 py-2.5 text-right">
                    {["held", "pending"].includes(p.status) && <Button size="sm" variant="success" onClick={async () => { await api(`/admin/payouts/${p.id}/release`, { method: "POST" }); reload(); }}>{t("release")}</Button>}
                    {p.status === "pending" && <Button size="sm" variant="ghost" onClick={async () => { await api(`/admin/payouts/${p.id}/hold`, { method: "POST" }); reload(); }}>{t("hold")}</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Locations() {
  const { t } = useApp();
  const { data, isPending: loading, refetch } = useApi<{ cities: any[] }>("/meta/locations");
  const reload = () => void refetch();
  const [city, setCity] = useState({ name: "", nameHi: "" });
  const [dist, setDist] = useState({ cityId: "", name: "", nameHi: "" });
  const [area, setArea] = useState({ districtId: "", name: "", pincode: "" });
  const [err, setErr] = useState<string | null>(null);
  const post = async (path: string, body: unknown, reset: () => void) => {
    setErr(null);
    try { await api(`/admin/locations/${path}`, { body }); reset(); reload(); } catch (e: any) { setErr(e.message); }
  };
  if (loading || !data) return <Spinner />;
  const districts = data.cities.flatMap((c) => c.districts.map((d: any) => ({ ...d, cityName: c.name })));
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        {data.cities.map((c) => (
          <Card key={c.id}>
            <h3 className="font-display text-xl font-semibold">{c.name} <span className="text-base font-normal text-muted">{c.nameHi}</span></h3>
            {c.districts.map((d: any) => (
              <div key={d.id} className="mt-3">
                <p className="font-medium">{d.name} <span className="text-muted">{d.nameHi}</span></p>
                <div className="mt-1 flex flex-wrap gap-1.5">{d.areas.map((a: any) => <Badge key={a.id}>{a.name} · {a.pincode}</Badge>)}</div>
              </div>
            ))}
          </Card>
        ))}
      </div>
      <div className="space-y-4">
        {err && <Alert tone="error">{err}</Alert>}
        <Card className="space-y-2">
          <h3 className="font-semibold">{t("addCity")}</h3>
          <Input placeholder={t("name")} value={city.name} onChange={(e) => setCity({ ...city, name: e.target.value })} />
          <Input placeholder="हिंदी नाम" value={city.nameHi} onChange={(e) => setCity({ ...city, nameHi: e.target.value })} />
          <Button size="sm" disabled={!city.name} onClick={() => post("cities", { name: city.name, nameHi: city.nameHi || undefined }, () => setCity({ name: "", nameHi: "" }))}>{t("add")}</Button>
        </Card>
        <Card className="space-y-2">
          <h3 className="font-semibold">{t("addDistrict")}</h3>
          <Select value={dist.cityId} onChange={(e) => setDist({ ...dist, cityId: e.target.value })}><option value="">{t("city")}</option>{data.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Input placeholder={t("name")} value={dist.name} onChange={(e) => setDist({ ...dist, name: e.target.value })} />
          <Input placeholder="हिंदी नाम" value={dist.nameHi} onChange={(e) => setDist({ ...dist, nameHi: e.target.value })} />
          <Button size="sm" disabled={!dist.cityId || !dist.name} onClick={() => post("districts", { cityId: Number(dist.cityId), name: dist.name, nameHi: dist.nameHi || undefined }, () => setDist({ cityId: "", name: "", nameHi: "" }))}>{t("add")}</Button>
        </Card>
        <Card className="space-y-2">
          <h3 className="font-semibold">{t("addArea")}</h3>
          <Select value={area.districtId} onChange={(e) => setArea({ ...area, districtId: e.target.value })}><option value="">{t("district")}</option>{districts.map((d) => <option key={d.id} value={d.id}>{d.cityName} · {d.name}</option>)}</Select>
          <Input placeholder={t("name")} value={area.name} onChange={(e) => setArea({ ...area, name: e.target.value })} />
          <Field><Input placeholder={t("pincode")} maxLength={6} value={area.pincode} onChange={(e) => setArea({ ...area, pincode: e.target.value.replace(/\D/g, "") })} /></Field>
          <Button size="sm" disabled={!area.districtId || !area.name || area.pincode.length !== 6} onClick={() => post("areas", { districtId: Number(area.districtId), name: area.name, pincode: area.pincode }, () => setArea({ districtId: "", name: "", pincode: "" }))}>{t("add")}</Button>
        </Card>
      </div>
    </div>
  );
}

function Flagged() {
  const { t, lang } = useApp();
  const { data, isPending: loading } = useApi<any[]>("/admin/blocked-messages");
  if (loading) return <Spinner />;
  if (!data?.length) return <Empty>{t("none")}</Empty>;
  return (
    <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-white">
      {data.map((m) => (
        <div key={m.id} className="px-5 py-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
            <span><Link href={`/admin/orders/${m.orderId}`} className="font-mono underline">{m.orderCode}</Link> · {m.senderRole} {m.senderPhone} · <Badge tone="bad">{m.blockReason}</Badge></span>
            <span>{dateTime(m.createdAt, lang)}</span>
          </div>
          <p className="mt-1">{m.body}</p>
        </div>
      ))}
    </div>
  );
}
