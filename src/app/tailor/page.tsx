"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import type { OrderListItem } from "@/lib/types";
import { OrderList } from "@/components/OrderList";
import { useApp } from "@/components/providers";
import { Alert, Badge, Button, PageHeader, Spinner, Toggle, cx } from "@/components/ui";

const TABS = {
  active: ["requested", "accepted", "paid", "fabric_received", "stitching", "ready", "delivered", "disputed"],
  past: ["completed", "declined", "expired", "cancelled", "refunded"],
} as const;

export default function TailorHome() {
  const { t } = useApp();
  const [tab, setTab] = useState<keyof typeof TABS>("active");
  const qc = useQueryClient();
  const profile = useApi<{ profile: any; missing: string[] }>("/tailor/profile");
  const orders = useApi<OrderListItem[]>("/orders");
  const p = profile.data?.profile;
  const list = (orders.data ?? []).filter((o) => (TABS[tab] as readonly string[]).includes(o.status));
  const count = (k: keyof typeof TABS) => (orders.data ?? []).filter((o) => (TABS[k] as readonly string[]).includes(o.status)).length;

  async function toggleAccepting(v: boolean) {
    await api("/tailor/profile", { method: "PUT", body: { accepting: v } });
    await qc.invalidateQueries({ queryKey: ["/tailor/profile"] });
  }

  return (
    <>
      <PageHeader title={p?.shopName || t("dashboard")}
        action={
          <div className="flex flex-wrap items-center gap-4">
            {p?.status === "approved" && <Toggle checked={p.accepting} onChange={toggleAccepting} label={t("accepting")} />}
            <Link href="/tailor/orders/new"><Button>+ {t("newOrder")}</Button></Link>
          </div>
        } />
      {profile.isPending ? <Spinner /> : p && p.status !== "approved" && (
        <Alert tone={p.status === "rejected" || p.status === "suspended" ? "error" : "warn"} className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <b>{t("appStatus")}:</b> <Badge tone="warn">{t(`st_${p.status}` as "st_draft")}</Badge>
              {p.rejectionReason && <p className="mt-1">{p.rejectionReason}</p>}
              {p.status === "draft" && <p className="mt-1">{t("completeProfile")}</p>}
              {profile.data!.missing.length > 0 && <p className="mt-1 text-xs">{profile.data!.missing.join(" · ")}</p>}
            </div>
            <div className="flex gap-2">
              <Link href="/tailor/profile"><Button size="sm" variant="secondary">{t("shopProfile")}</Button></Link>
              <Link href="/tailor/pricing"><Button size="sm" variant="secondary">{t("priceList")}</Button></Link>
            </div>
          </div>
        </Alert>
      )}
      <div className="mb-4 flex gap-1 border-b border-line">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={cx("-mb-px border-b-2 px-4 py-2.5 text-sm font-medium", tab === k ? "border-marigold text-ink" : "border-transparent text-muted hover:text-ink")}>
            {t(k)} {count(k) > 0 && <span className={cx("ml-1 rounded-full px-1.5 text-xs", "bg-paper-2")}>{count(k)}</span>}
          </button>
        ))}
      </div>
      {orders.isPending ? <Spinner /> : <OrderList orders={list} role="tailor" />}
    </>
  );
}
