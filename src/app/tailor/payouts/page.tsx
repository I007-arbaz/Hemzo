"use client";

import Link from "next/link";
import { useApi } from "@/lib/query";
import { dateTime, rupees } from "@/lib/format";
import { useApp } from "@/components/providers";
import { Badge, Card, Empty, PageHeader, Spinner, cx } from "@/components/ui";

type P = { id: string; type: string; amountPaise: number; status: string; note: string | null; createdAt: string; orderCode: string; orderId: string };

export default function Payouts() {
  const { t, lang } = useApp();
  const { data, isPending: loading } = useApi<{ payouts: P[]; releasedPaise: number; heldPaise: number }>("/tailor/payouts");
  return (
    <>
      <PageHeader title={t("payouts")} sub={t("earningsNote")} />
      {loading || !data ? <Spinner /> : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            <Card><p className="text-sm text-muted">{t("released")}</p><p className="font-display text-3xl font-semibold">{rupees(data.releasedPaise)}</p></Card>
            <Card><p className="text-sm text-muted">{t("held")}</p><p className="font-display text-3xl font-semibold">{rupees(data.heldPaise)}</p></Card>
          </div>
          {!data.payouts.length ? <Empty>{t("none")}</Empty> : (
            <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white">
              <table className="w-full text-sm">
                <thead className="bg-paper-2/60 text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">{t("date")}</th><th className="px-4 py-2">{t("order")}</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">{t("status")}</th><th className="px-4 py-2 text-right">{t("amount")}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {data.payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 text-muted">{dateTime(p.createdAt, lang)}</td>
                      <td className="px-4 py-2.5"><Link className="font-mono underline" href={`/tailor/orders/${p.orderId}`}>{p.orderCode}</Link></td>
                      <td className="px-4 py-2.5">{t(p.type as "advance")}<div className="text-xs text-muted">{p.note}</div></td>
                      <td className="px-4 py-2.5"><Badge tone={p.status === "released" ? "good" : p.status === "held" ? "warn" : "neutral"}>{p.status}</Badge></td>
                      <td className={cx("px-4 py-2.5 text-right tabular-nums font-medium", p.amountPaise < 0 && "text-thread")}>{rupees(p.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
