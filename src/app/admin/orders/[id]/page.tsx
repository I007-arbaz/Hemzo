"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { dateTime, rupees } from "@/lib/format";
import type { Order } from "@/lib/types";
import { PriceBreakdown } from "@/components/PriceBreakdown";
import { useApp } from "@/components/providers";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Select,
  Spinner,
  statusTone,
  cx,
} from "@/components/ui";

export default function AdminOrder() {
  const { id } = useParams<{ id: string }>();
  const { t, L, meta, statusLabel, lang } = useApp();
  const qc = useQueryClient();
  const path = `/admin/orders/${id}`;
  const { data: o, isPending: loading, error } = useApi<Order>(path);
  const setData = (next: Order) => qc.setQueryData([path], next);
  const msgs = useApi<any[]>(`/orders/${id}/messages`);
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState("");
  const [by, setBy] = useState("admin");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Spinner />;
  if (error || !o) return <Alert tone="error">{error?.message}</Alert>;
  const cancellable = [
    "requested",
    "accepted",
    "paid",
    "fabric_received",
    "stitching",
    "ready",
  ].includes(o.status);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-muted hover:text-ink">
          ← {t("admin")}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-semibold">{o.code}</h1>
          <Badge tone={statusTone(o.status)} className="px-3 py-1 text-sm">
            {statusLabel(o.status, o.statusLabel)}
          </Badge>
          {o.kind === "alteration" && <Badge>{t("alterationOrders")}</Badge>}
        </div>
        <p className="text-ink-soft">
          {L(meta?.garments.find((g) => g.code === o.garment))} ·{" "}
          {o.tailor?.shopName} ({o.tailor?.phone}) · {o.customer.firstName} (
          {o.customer.phone})
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h2 className="mb-2 font-semibold">{t("priceBreakdown")}</h2>
          <PriceBreakdown price={o.price} />
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">{t("payouts")}</h2>
          {!o.payouts.length ? (
            <p className="text-sm text-muted">{t("none")}</p>
          ) : (
            o.payouts.map((p, i) => (
              <div key={i} className="flex justify-between py-1 text-sm">
                <span>
                  {p.type} <Badge>{p.status}</Badge>
                </span>
                <span
                  className={cx(
                    "tabular-nums",
                    p.amountPaise < 0 && "text-thread",
                  )}
                >
                  {rupees(p.amountPaise)}
                </span>
              </div>
            ))
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">{t("timeline")}</h2>
          {o.history.map((h, i) => (
            <p key={i} className="text-sm">
              <b>{statusLabel(h.to, h.label)}</b>{" "}
              <span className="text-muted">
                · {h.actorRole} · {dateTime(h.at, lang)}
              </span>
              {h.note && (
                <span className="block text-xs text-muted">{h.note}</span>
              )}
            </p>
          ))}
        </Card>
      </div>
      <Card>
        <h2 className="mb-2 font-semibold">{t("chat")}</h2>
        {!msgs.data?.length ? (
          <p className="text-sm text-muted">{t("none")}</p>
        ) : (
          msgs.data.map((m) => (
            <p
              key={m.id}
              className={cx("py-1 text-sm", m.blocked && "text-thread")}
            >
              <b>{m.fromRole}:</b> {m.body}{" "}
              {m.blocked && <Badge tone="bad">{m.blockReason}</Badge>}{" "}
              <span className="text-xs text-muted">
                {dateTime(m.createdAt, lang)}
              </span>
            </p>
          ))
        )}
      </Card>
      {cancellable && (
        <Card className="space-y-3 border-thread/30">
          <h2 className="font-semibold text-thread">{t("cancelOrder")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("reason")}>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <Field
              label={`${t("refund")} ₹`}
              hint={`Max ${rupees(o.totalPaise)} — blank = full`}
            >
              <Input
                type="number"
                value={refund}
                onChange={(e) => setRefund(e.target.value)}
              />
            </Field>
            <Field label="Caused by">
              <Select value={by} onChange={(e) => setBy(e.target.value)}>
                <option value="admin">admin</option>
                <option value="customer">{t("customer")}</option>
                <option value="tailor">{t("tailor")}</option>
              </Select>
            </Field>
          </div>
          {err && <Alert tone="error">{err}</Alert>}
          <Button
            variant="danger"
            loading={busy}
            disabled={reason.length < 3}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                setData(
                  await api<Order>(`/admin/orders/${o.id}/cancel`, {
                    body: {
                      reason,
                      refundPaise: refund ? Number(refund) * 100 : undefined,
                      cancelledBy: by,
                    },
                  }),
                );
              } catch (e: any) {
                setErr(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("cancelOrder")}
          </Button>
        </Card>
      )}
    </div>
  );
}
