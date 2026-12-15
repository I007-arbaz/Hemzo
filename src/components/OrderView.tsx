"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { dateOnly, dateTime, rupees, timeLeft } from "@/lib/format";
import type { Order } from "@/lib/types";
import { Chat } from "./Chat";
import { ImageUpload } from "./ImageUpload";
import { PriceBreakdown } from "./PriceBreakdown";
import { useApp } from "./providers";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  StarInput,
  Stars,
  Textarea,
  Toggle,
  statusTone,
  cx,
} from "./ui";

type Role = "customer" | "tailor";

export function OrderView({
  order,
  role,
  onChange,
}: {
  order: Order;
  role: Role;
  onChange: (o: Order) => void;
}) {
  const { t, L, meta, statusLabel, lang } = useApp();
  const garment =
    L(meta?.garments.find((g) => g.code === order.garment)) || order.garment;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(path: string, body?: unknown, key = path) {
    setBusy(key);
    setError(null);
    try {
      const o = await api<Order>(`/orders/${order.id}/${path}`, {
        method: "POST",
        body: body ?? {},
      });
      onChange(o);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const contactShown = !!order.tailor.address;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted">
            <Link
              href={role === "customer" ? "/customer" : "/tailor"}
              className="hover:text-ink"
            >
              ← {t("back")}
            </Link>
            <span>·</span>
            <span className="font-mono">{order.code}</span>
            {order.kind === "alteration" && (
              <Badge tone="info">{t("alterationOrders")}</Badge>
            )}
          </div>
          <h1 className="mt-1 font-display text-3xl font-semibold">
            {garment}
          </h1>
          <p className="text-ink-soft">
            {role === "customer"
              ? order.tailor.shopName
              : `${t("customerName")}: ${order.customer.name ?? order.customer.firstName}`}
            {order.tailor.area && role === "customer"
              ? ` · ${order.tailor.area}`
              : ""}
          </p>
        </div>
        <Badge tone={statusTone(order.status)} className="px-3 py-1 text-sm">
          {statusLabel(order.status, order.statusLabel)}
        </Badge>
      </div>

      {order.parentOrderId && (
        <Alert className="mb-4">
          {t("alterationOrders")} →{" "}
          <Link
            className="underline"
            href={`/${role}/orders/${order.parentOrderId}`}
          >
            {t("order")}
          </Link>
        </Alert>
      )}
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="border-ink/20">
            {role === "customer" ? (
              <CustomerActions
                order={order}
                act={act}
                busy={busy}
                onChange={onChange}
              />
            ) : (
              <TailorActions order={order} act={act} busy={busy} />
            )}
          </Card>

          {!["requested", "declined", "expired"].includes(order.status) ||
          role === "customer" ||
          role === "tailor" ? (
            <Card>
              <h2 className="mb-3 font-semibold">{t("chat")}</h2>
              <Chat orderId={order.id} />
            </Card>
          ) : null}

          <Card>
            <h2 className="mb-3 font-semibold">{t("timeline")}</h2>
            <ol className="relative ml-2 border-l-2 border-line">
              {order.history.map((h, i) => (
                <li key={i} className="mb-4 ml-4 last:mb-0">
                  <span
                    className={cx(
                      "absolute -left-1.75 mt-1.5 h-3 w-3 rounded-full border-2 border-white",
                      i === order.history.length - 1 ? "bg-marigold" : "bg-ink",
                    )}
                  />
                  <div className="text-sm font-medium">
                    {statusLabel(h.to, h.label)}
                  </div>
                  <div className="text-xs text-muted">
                    {dateTime(h.at, lang)}
                    {h.note ? ` · ${h.note}` : ""}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-2 font-semibold">{t("priceBreakdown")}</h2>
            <PriceBreakdown price={order.price} showFee={role === "customer"} />
            {order.dueDate && (
              <p className="mt-3 text-xs text-muted">
                {t("deliveryDate")}: {dateOnly(order.dueDate, lang)}
              </p>
            )}
            <div className="mt-3 flex items-center justify-between border-t border-dashed border-line pt-3 text-sm">
              <span className="text-ink-soft">{t("paymentStatus")}</span>
              <Badge tone={order.paymentReceived ? "good" : "warn"}>
                {order.paymentReceived ? t("paymentReceived") : t("paymentPending")}
              </Badge>
            </div>
            {order.paymentReceived && (
              <p className="mt-1 text-xs text-muted">{t("paidToTailor")}</p>
            )}
          </Card>

          {role === "customer" && (
            <Card>
              <h2 className="mb-2 font-semibold">{t("shopAddress")}</h2>
              {contactShown ? (
                <div className="space-y-1 text-sm">
                  <p>{order.tailor.address}</p>
                  <p>
                    {t("contact")}:{" "}
                    <a
                      className="font-medium underline"
                      href={`tel:${order.tailor.phone}`}
                    >
                      {order.tailor.phone}
                    </a>
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted">
                  {order.tailor.area}, {order.tailor.city}
                </p>
              )}
            </Card>
          )}
          {role === "tailor" && order.customer.phone && (
            <Card>
              <h2 className="mb-1 font-semibold">{t("contact")}</h2>
              <p className="text-sm">
                {order.customer.name ?? order.customer.firstName} ·{" "}
                <a className="underline" href={`tel:${order.customer.phone}`}>
                  {order.customer.phone}
                </a>
              </p>
            </Card>
          )}

          <Card>
            <h2 className="mb-1 font-semibold">{t("frozenMeasurements")}</h2>
            <p className="mb-3 text-xs text-muted">
              {order.measurementProfileName}
            </p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {(meta?.measurementFields ?? [])
                .filter((f) => order.measurements[f.key] !== undefined)
                .map((f) => (
                  <div
                    key={f.key}
                    className="flex justify-between border-b border-dotted border-line py-0.5"
                  >
                    <dt className="text-ink-soft">
                      {f.no}. {L(f)}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {order.measurements[f.key]}
                    </dd>
                  </div>
                ))}
            </dl>
          </Card>

          <Card>
            <h2 className="mb-2 font-semibold">{t("fabric")}</h2>
            <p className="text-sm">
              {order.fabricSource === "customer"
                ? t("fabricCustomer")
                : `${order.fabric?.name} · ${order.fabric?.meters} m`}
            </p>
            {order.fabricLengthCm && (
              <p className="mt-1 text-sm text-ink-soft">
                {t("fabricReceivedInfo")}: {order.fabricLengthCm} cm
              </p>
            )}
            {order.fabricShortFlag && (
              <Alert tone="warn" className="mt-2">
                {t("fabricShort")}
              </Alert>
            )}
            {order.fabricPhotoUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */ <img
                src={order.fabricPhotoUrl}
                alt=""
                className="mt-2 h-24 rounded-lg object-cover"
              />
            )}
            {order.addons.length > 0 && (
              <p className="mt-2 text-sm text-ink-soft">
                {t("addons")}:{" "}
                {order.addons
                  .map((a) => L(meta?.addons.find((x) => x.code === a)) || a)
                  .join(", ")}
              </p>
            )}
            {order.notes && (
              <p className="mt-2 rounded-lg bg-paper-2 p-2 text-sm">
                “{order.notes}”
              </p>
            )}
          </Card>

          {role === "tailor" && order.payouts.length > 0 && (
            <Card>
              <h2 className="mb-2 font-semibold">{t("payouts")}</h2>
              {order.payouts.map((p, i) => (
                <div key={i} className="flex justify-between py-1 text-sm">
                  <span>
                    {t(p.type as "advance")}{" "}
                    <Badge tone={p.status === "released" ? "good" : "warn"}>
                      {t(p.status as "released")}
                    </Badge>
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
              ))}
            </Card>
          )}

          {order.alterations.length > 0 && (
            <Card>
              <h2 className="mb-2 font-semibold">{t("alterationOrders")}</h2>
              {order.alterations.map((a) => (
                <Link
                  key={a.id}
                  href={`/${role}/orders/${a.id}`}
                  className="flex justify-between py-1 text-sm hover:underline"
                >
                  <span className="font-mono">{a.code}</span>
                  <Badge tone={statusTone(a.status)}>
                    {statusLabel(a.status)}
                  </Badge>
                </Link>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

type ActProps = {
  order: Order;
  act: (path: string, body?: unknown, key?: string) => Promise<void>;
  busy: string | null;
};

function CancelButton({ act, busy }: Pick<ActProps, "act" | "busy">) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open)
    return (
      <Button
        variant="ghost"
        className="text-thread"
        onClick={() => setOpen(true)}
      >
        {t("cancelOrder")}
      </Button>
    );
  return (
    <div className="mt-3 w-full space-y-2 rounded-xl border border-thread/20 bg-thread/5 p-3">
      <p className="text-sm font-medium">{t("cancelConfirm")}</p>
      <Input
        placeholder={t("reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-2">
        <Button
          variant="danger"
          size="sm"
          loading={busy === "cancel"}
          onClick={() => act("cancel", { reason: reason || undefined })}
        >
          {t("cancelOrder")}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          {t("close")}
        </Button>
      </div>
    </div>
  );
}

function CustomerActions({
  order,
  act,
  busy,
  onChange,
}: ActProps & { onChange: (o: Order) => void }) {
  const { t, lang, statusLabel } = useApp();
  const s = order.status;

  return (
    <div className="space-y-4">
      {s === "requested" && (
        <>
          <p>
            {t("respondBy")} <b>{timeLeft(order.respondBy)}</b>.
          </p>
          <div className="flex flex-wrap gap-2">
            <CancelButton act={act} busy={busy} />
          </div>
        </>
      )}
      {["accepted", "paid", "fabric_received", "stitching"].includes(s) && (
        <p className="text-ink-soft">
          {s === "stitching" ? `${t("stitching")}…` : t("orderCreated")}
          {order.dueDate &&
            ` · ${t("deliveryDate")}: ${dateOnly(order.dueDate, lang)}`}
        </p>
      )}
      {s === "ready" && (
        <p className="font-medium">
          {statusLabel(order.status, order.statusLabel)} · {order.tailor.shopName}
        </p>
      )}
      {s === "delivered" && (
        <>
          <Button
            size="lg"
            variant="success"
            loading={busy === "confirm"}
            onClick={() => act("confirm")}
          >
            {t("confirmReceipt")}
          </Button>
          <p className="text-sm text-muted">
            {t("autoConfirmIn")} {timeLeft(order.autoConfirmAt)}
          </p>
        </>
      )}
      {s === "disputed" && (
        <Alert tone="warn">
          {t("disputeOpen")}: {order.dispute?.reason}
        </Alert>
      )}
      {order.dispute?.status === "resolved" && (
        <Alert>
          {t("resolve")}: {order.dispute.outcome} —{" "}
          {order.dispute.resolutionNote}
        </Alert>
      )}
      {["declined", "expired", "cancelled", "refunded"].includes(s) && (
        <p className="text-ink-soft">{order.history.at(-1)?.note}</p>
      )}
      {order.review && <ReviewDisplay order={order} />}
      {order.can.review && <ReviewForm order={order} onChange={onChange} />}
    </div>
  );
}

function ReviewDisplay({ order }: { order: Order }) {
  const { t } = useApp();
  const r = order.review!;
  return (
    <div className="rounded-xl bg-paper-2/60 p-3 text-sm">
      <div className="flex items-center justify-between">
        <b>{t("yourReview")}</b>
        <Stars value={r.overall} />
      </div>
      <p className="text-xs text-muted">
        {t("fit")} {r.fit} · {t("quality")} {r.quality} · {t("timeliness")}{" "}
        {r.timeliness}
      </p>
      {r.comment && <p className="mt-1">“{r.comment}”</p>}
      {r.tailorReply && (
        <p className="mt-2 border-l-2 border-marigold pl-2 text-ink-soft">
          <b>{t("tailorReply")}:</b> {r.tailorReply}
        </p>
      )}
    </div>
  );
}

function ReviewForm({
  order,
  onChange,
}: {
  order: Order;
  onChange: (o: Order) => void;
}) {
  const { t } = useApp();
  const [r, setR] = useState({
    fit: 0,
    quality: 0,
    timeliness: 0,
    comment: "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-xl border border-marigold/40 bg-marigold/5 p-4">
      <p className="font-semibold">{t("leaveReview")}</p>
      <StarInput
        label={t("fit")}
        value={r.fit}
        onChange={(v) => setR({ ...r, fit: v })}
      />
      <StarInput
        label={t("quality")}
        value={r.quality}
        onChange={(v) => setR({ ...r, quality: v })}
      />
      <StarInput
        label={t("timeliness")}
        value={r.timeliness}
        onChange={(v) => setR({ ...r, timeliness: v })}
      />
      <Textarea
        placeholder={t("comment")}
        value={r.comment}
        onChange={(e) => setR({ ...r, comment: e.target.value })}
      />
      {err && <p className="text-xs text-thread">{err}</p>}
      <Button
        disabled={!r.fit || !r.quality || !r.timeliness}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await api(`/orders/${order.id}/review`, {
              body: { ...r, comment: r.comment || undefined },
            });
            onChange(await api<Order>(`/orders/${order.id}`));
          } catch (e: any) {
            setErr(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t("submit")}
      </Button>
    </div>
  );
}

function TailorActions({ order, act, busy }: ActProps) {
  const { t } = useApp();
  const s = order.status;
  const [fabricPhoto, setFabricPhoto] = useState<string[]>([]);
  const [length, setLength] = useState("");
  const [tooShort, setTooShort] = useState(false);
  const [reply, setReply] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const canCancel = [
    "accepted",
    "paid",
    "fabric_received",
    "stitching",
    "ready",
  ].includes(s);

  return (
    <div className="space-y-4">
      {s === "requested" && (
        <>
          <p>
            {t("respondBy")} <b>{timeLeft(order.respondBy)}</b>.{" "}
            {t("priceLocked")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="success"
              loading={busy === "accept"}
              onClick={() => act("accept")}
            >
              {t("accept")}
            </Button>
            <Input
              className="max-w-56"
              placeholder={`${t("reason")} (${t("optional")})`}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
            />
            <Button
              variant="secondary"
              loading={busy === "decline"}
              onClick={() =>
                act("decline", { reason: declineReason || undefined })
              }
            >
              {t("decline")}
            </Button>
          </div>
        </>
      )}
      {order.can.markPaid && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper-2/60 p-3">
          <span className="text-sm">
            {t("paymentStatus")}: <b>{t("paymentPending")}</b>
          </span>
          <Button
            size="sm"
            variant="secondary"
            loading={busy === "payment-received"}
            onClick={() => act("payment-received")}
          >
            {t("markPaymentReceived")}
          </Button>
        </div>
      )}
      {["accepted", "paid"].includes(s) &&
        order.fabricSource === "customer" &&
        order.kind === "order" && (
          <div className="space-y-3">
            <p className="font-semibold">{t("markFabricReceived")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("fabricPhoto")}>
                <ImageUpload value={fabricPhoto} onChange={setFabricPhoto} />
              </Field>
              <Field label={t("fabricLength")}>
                <Input
                  type="number"
                  suffix="cm"
                  value={length}
                  onChange={(e) => setLength(e.target.value)}
                />
              </Field>
            </div>
            <Toggle
              checked={tooShort}
              onChange={setTooShort}
              label={t("tooShort")}
            />
            <div>
              <Button
                disabled={!fabricPhoto.length || !length}
                loading={busy === "fabric-received"}
                onClick={() =>
                  act("fabric-received", {
                    photoUrl: fabricPhoto[0],
                    lengthCm: Number(length),
                    tooShort,
                  })
                }
              >
                {t("markFabricReceived")}
              </Button>
            </div>
          </div>
        )}
      {((["accepted", "paid"].includes(s) &&
        (order.fabricSource === "tailor" || order.kind === "alteration")) ||
        s === "fabric_received") && (
        <div className="flex flex-wrap gap-2">
          {order.fabricShortFlag && (
            <Button
              variant="secondary"
              loading={busy === "clear-fabric-flag"}
              onClick={() => act("clear-fabric-flag")}
            >
              {t("clearFlag")}
            </Button>
          )}
          <Button
            disabled={order.fabricShortFlag}
            loading={busy === "start-stitching"}
            onClick={() => act("start-stitching")}
          >
            {t("startStitching")}
          </Button>
        </div>
      )}
      {s === "stitching" && (
        <Button loading={busy === "ready"} onClick={() => act("ready")}>
          {t("markReady")}
        </Button>
      )}
      {s === "ready" && (
        <Button
          variant="success"
          loading={busy === "deliver"}
          onClick={() => act("deliver")}
        >
          {t("markDelivered")}
        </Button>
      )}
      {s === "delivered" && (
        <p className="text-ink-soft">
          {t("waitingCustomerConfirm")} {t("autoConfirmIn")}{" "}
          {timeLeft(order.autoConfirmAt)}
        </p>
      )}
      {s === "disputed" && (
        <Alert tone="warn">
          {t("disputeOpen")}: {order.dispute?.reason}
        </Alert>
      )}
      {["declined", "expired", "cancelled", "refunded", "completed"].includes(
        s,
      ) &&
        !order.review && (
          <p className="text-ink-soft">{order.history.at(-1)?.note ?? ""}</p>
        )}
      {order.review && (
        <div className="rounded-xl bg-paper-2/60 p-3 text-sm">
          <div className="flex items-center justify-between">
            <b>{t("reviews")}</b>
            <Stars value={order.review.overall} />
          </div>
          {order.review.comment && (
            <p className="mt-1">“{order.review.comment}”</p>
          )}
          {order.review.tailorReply ? (
            <p className="mt-2 border-l-2 border-marigold pl-2">
              <b>{t("tailorReply")}:</b> {order.review.tailorReply}
            </p>
          ) : (
            <div className="mt-2 flex gap-2">
              <Input
                placeholder={t("replyToReview")}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <Button
                size="sm"
                disabled={!reply.trim()}
                loading={busy === "review/reply"}
                onClick={() => act("review/reply", { reply })}
              >
                {t("send")}
              </Button>
            </div>
          )}
        </div>
      )}
      {canCancel && (
        <div>
          <CancelButton act={act} busy={busy} />
        </div>
      )}
    </div>
  );
}
