"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useApi } from "@/lib/query";
import { dateOnly, rupees } from "@/lib/format";
import type { TailorCard } from "@/lib/types";
import { useApp } from "@/components/providers";
import { Alert, Badge, Card, Spinner, Stars } from "@/components/ui";

type TailorPage = {
  tailor: TailorCard;
  prices: { garment: string; basePricePaise: number; turnaroundDays: number }[];
  reviews: { id: string; overall: number; fit: number; quality: number; timeliness: number; comment: string | null; tailorReply: string | null; createdAt: string; customerFirstName: string }[];
};

export default function TailorDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, L, meta, lang } = useApp();
  const page = useApi<TailorPage>(`/browse/tailors/${id}`);

  if (page.isPending) return <Spinner />;
  if (page.error || !page.data) return <Alert tone="error">{page.error?.message}</Alert>;
  const { tailor: tl, prices, reviews } = page.data;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Link href="/customer/tailors" className="text-sm text-muted hover:text-ink">← {t("back")}</Link>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-semibold">{tl.shopName}</h1>
            {tl.verified && <Badge tone="good">✓ {t("verified")}</Badge>}
            {tl.isNew && <Badge tone="accent">{t("newBadge")}</Badge>}
          </div>
          <p className="text-ink-soft">{tl.area}, {tl.district}, {tl.city} · {tl.pincode}</p>
          <div className="mt-1 flex items-center gap-2 text-sm">
            <Stars value={tl.ratingAvg} size="md" /> <span>{tl.ratingAvg || "—"}</span>
            <span className="text-muted">· {tl.ratingCount} {t("reviews")} · {tl.completedOrders} {t("orders")}{tl.onTimeRate != null ? ` · ${tl.onTimeRate}% ${t("onTime")}` : ""}</span>
          </div>
          {tl.about && <p className="mt-3 max-w-2xl">{tl.about}</p>}
        </div>

        <div>
          <h2 className="mb-2 font-semibold">{t("portfolio")}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {[tl.shopPhotoUrl, ...tl.portfolio].filter(Boolean).map((u, i) => <img key={i} src={u!} alt="" className="aspect-square w-full rounded-xl object-cover" />)}
          </div>
        </div>

        <div>
          <h2 className="mb-2 font-semibold">{t("priceList")}</h2>
          <div className="flex flex-wrap gap-2">
            {prices.map((p) => (
              <span key={p.garment} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm">
                {L(meta?.garments.find((g) => g.code === p.garment))} · {rupees(p.basePricePaise)} · {p.turnaroundDays} {t("days")}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h2 className="mb-2 font-semibold">{t("reviews")}</h2>
          {!reviews.length ? <p className="text-sm text-muted">{t("none")}</p> : (
            <div className="space-y-3">
              {reviews.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="flex items-center justify-between"><span className="font-medium">{r.customerFirstName}</span><Stars value={r.overall} /></div>
                  <p className="text-xs text-muted">{t("fit")} {r.fit} · {t("quality")} {r.quality} · {t("timeliness")} {r.timeliness} · {dateOnly(r.createdAt, lang)}</p>
                  {r.comment && <p className="mt-1 text-sm">{r.comment}</p>}
                  {r.tailorReply && <p className="mt-2 border-l-2 border-marigold pl-2 text-sm text-ink-soft"><b>{t("tailorReply")}:</b> {r.tailorReply}</p>}
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <Card className="space-y-3 border-ink/20">
          <h2 className="font-display text-xl font-semibold">{t("visitShop")}</h2>
          {!tl.accepting && <Alert tone="warn">{t("notAccepting")}</Alert>}
          <div className="text-sm">
            <p className="text-ink-soft">{tl.area}, {tl.district}, {tl.city} · {tl.pincode}</p>
          </div>
          <p className="text-sm text-muted">{t("tailorFeedD")}</p>
        </Card>
      </div>
    </div>
  );
}
