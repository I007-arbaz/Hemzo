"use client";

import Image from "next/image";
import Link from "next/link";
import { dateOnly, rupees, timeLeft } from "@/lib/format";
import { GARMENT_IMAGES } from "@/lib/garmentImages";
import type { OrderListItem } from "@/lib/types";
import { useApp } from "./providers";
import { Badge, Empty, statusTone } from "./ui";

export function OrderList({
  orders,
  role,
}: {
  orders: OrderListItem[];
  role: "customer" | "tailor";
}) {
  const { t, L, meta, statusLabel, lang } = useApp();
  if (!orders.length) return <Empty>{t("none")}</Empty>;
  return (
    <div className="divide-y divide-line overflow-hidden rounded-card border border-line bg-white">
      {orders.map((o) => (
        <Link
          key={o.id}
          href={`/${role}/orders/${o.id}`}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 transition hover:bg-paper/60"
        >
          {role === "customer" && GARMENT_IMAGES[o.garment] && (
            <Image
              src={GARMENT_IMAGES[o.garment]!}
              alt=""
              sizes="48px"
              className="h-14 w-12 rounded-lg object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold">
                {L(meta?.garments.find((g) => g.code === o.garment)) ||
                  o.garment}
              </span>
              {o.kind === "alteration" && (
                <Badge>{t("alterationOrders")}</Badge>
              )}
              <span className="font-mono text-xs text-muted">{o.code}</span>
            </div>
            <div className="text-sm text-ink-soft">
              {role === "tailor" && `${o.customerFirstName} · `}
              {dateOnly(o.createdAt, lang)}
              {o.status === "requested" && o.respondBy && (
                <> · ⏱ {timeLeft(o.respondBy)}</>
              )}
            </div>
          </div>
          <span className="tabular-nums font-medium">
            {rupees(o.totalPaise)}
          </span>
          <Badge tone={statusTone(o.status)}>
            {statusLabel(o.status, o.statusLabel)}
          </Badge>
        </Link>
      ))}
    </div>
  );
}
