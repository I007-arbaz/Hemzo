"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { useApi } from "@/lib/query";
import { rupees } from "@/lib/format";
import type { TailorCard } from "@/lib/types";
import { useApp } from "@/components/providers";
import { Alert, Badge, Empty, Field, PageHeader, Select, Spinner, Stars, cx } from "@/components/ui";

/** Feed of approved tailors. Customers visit the shop; the tailor adds the order. */
export default function TailorFeed() {
  const { t, cities, lang } = useApp();
  const [cityId, setCityId] = useState<number | undefined>();
  const [districtId, setDistrictId] = useState<number | undefined>();
  const city = cities.find((c) => c.id === cityId);
  const qs = new URLSearchParams();
  if (cityId) qs.set("cityId", String(cityId));
  if (districtId) qs.set("districtId", String(districtId));
  const path = `/browse/tailors${qs.size ? `?${qs}` : ""}`;
  const { data, isPending, error } = useApi<{ tailors: TailorCard[] }>(path, { placeholderData: keepPreviousData });

  return (
    <>
      <PageHeader title={t("tailorFeed")} sub={t("tailorFeedD")} />
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-xl bg-paper-2/60 p-3">
        <Field label={t("city")}>
          <Select value={cityId ?? ""} onChange={(e) => { setCityId(Number(e.target.value) || undefined); setDistrictId(undefined); }}>
            <option value="">{t("all")}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{lang === "hi" && c.nameHi ? c.nameHi : c.name}</option>)}
          </Select>
        </Field>
        <Field label={`${t("district")} (${t("optional")})`}>
          <Select value={districtId ?? ""} disabled={!city} onChange={(e) => setDistrictId(Number(e.target.value) || undefined)}>
            <option value="">{t("anyDistrict")}</option>
            {city?.districts.map((d) => <option key={d.id} value={d.id}>{lang === "hi" && d.nameHi ? d.nameHi : d.name}</option>)}
          </Select>
        </Field>
      </div>
      {error && <Alert tone="error">{error.message}</Alert>}
      {isPending ? <Spinner /> : !data?.tailors.length ? <Empty>{t("noTailors")}</Empty> : (
        <>
          <p className="mb-3 text-sm text-muted">{data.tailors.length} {t("tailorsFound")}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.tailors.map((tl) => <FeedCard key={tl.id} tailor={tl} />)}
          </div>
        </>
      )}
    </>
  );
}

function FeedCard({ tailor: tl }: { tailor: TailorCard }) {
  const { t, L, meta } = useApp();
  return (
    <Link href={`/customer/tailors/${tl.id}`} className={cx("group overflow-hidden rounded-[var(--radius-card)] border border-line bg-white transition hover:-translate-y-0.5 hover:shadow-md", !tl.accepting && "opacity-60")}>
      <div className="grid h-36 grid-cols-3 gap-0.5 bg-paper-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {[tl.shopPhotoUrl, ...tl.portfolio].filter(Boolean).slice(0, 3).map((u, i) => <img key={i} src={u!} alt="" className="h-full w-full object-cover" />)}
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-tight group-hover:underline">{tl.shopName}</h3>
          <div className="flex shrink-0 gap-1">
            {tl.verified && <Badge tone="good">✓ {t("verified")}</Badge>}
            {tl.isNew && <Badge tone="accent">{t("newBadge")}</Badge>}
          </div>
        </div>
        <p className="text-sm text-ink-soft">{tl.area}{tl.district ? `, ${tl.district}` : ""}{tl.city ? `, ${tl.city}` : ""}</p>
        <div className="mt-1 flex items-center gap-2 text-sm">
          {tl.ratingCount > 0 ? <><Stars value={tl.ratingAvg} /> <span className="text-muted">{tl.ratingAvg} ({tl.ratingCount})</span></> : <span className="text-muted">— {t("reviews")}</span>}
        </div>
        <div className="mt-3 flex items-end justify-between gap-3 border-t border-dashed border-line pt-3">
          <div className="text-xs text-muted">
            {tl.completedOrders} {t("orders")}{tl.onTimeRate != null ? ` · ${tl.onTimeRate}% ${t("onTime")}` : ""}<br />
            {(tl.garments ?? []).map((g) => L(meta?.garments.find((x) => x.code === g)) || g).join(", ")}
          </div>
          {tl.priceFromPaise != null && (
            <div className="shrink-0 text-right font-display text-lg font-semibold"><span className="mr-1 text-xs font-normal text-muted">{t("from")}</span>{rupees(tl.priceFromPaise)}</div>
          )}
        </div>
        {!tl.accepting && <p className="mt-2 text-xs text-thread">{t("notAccepting")}</p>}
      </div>
    </Link>
  );
}
