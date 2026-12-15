"use client";

import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { dateTime } from "@/lib/format";
import { useApp } from "@/components/providers";
import { RoleGuardAny } from "@/components/RoleGuardAny";
import { Button, Empty, PageHeader, Spinner, cx } from "@/components/ui";

type N = { id: number; title: string; body: string; read: boolean; orderId: string | null; createdAt: string };

export default function Notifications() {
  const { t, user, lang } = useApp();
  const qc = useQueryClient();
  const { data, isPending: loading } = useApi<N[]>("/notifications");
  const base = user?.role === "tailor" ? "/tailor" : user?.role === "admin" ? "/admin" : "/customer";
  return (
    <RoleGuardAny>
      <PageHeader title={t("notifications")} action={<Button variant="secondary" size="sm" onClick={async () => { await api("/notifications/read-all", { method: "POST" }); await qc.invalidateQueries({ queryKey: ["/notifications"] }); }}>{t("markAllRead")}</Button>} />
      {loading ? <Spinner /> : !data?.length ? <Empty>{t("none")}</Empty> : (
        <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-white">
          {data.map((n) => {
            const inner = (
              <div className={cx("px-5 py-3", !n.read && "bg-marigold/5")}>
                <div className="flex justify-between gap-3"><span className="font-medium">{!n.read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-marigold" />}{n.title}</span><span className="text-xs text-muted">{dateTime(n.createdAt, lang)}</span></div>
                <p className="text-sm text-ink-soft">{n.body}</p>
              </div>
            );
            return n.orderId && user?.role !== "admin" ? <Link key={n.id} href={`${base}/orders/${n.orderId}`} className="block hover:bg-paper/60">{inner}</Link> : <div key={n.id}>{inner}</div>;
          })}
        </div>
      )}
    </RoleGuardAny>
  );
}
