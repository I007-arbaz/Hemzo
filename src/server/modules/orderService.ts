import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "../db/index";
import { RULES } from "../lib/catalog";
import { badRequest, conflict, forbidden, notFound } from "../lib/http";
import { advanceOf, rupees } from "../lib/money";
import { notify } from "../lib/notify";
import { paymentProvider } from "../providers/payment";
import { payoutProvider } from "../providers/payout";

export type OrderStatus = (typeof schema.orderStatusEnum.enumValues)[number];
export type Actor = {
  id: string | null;
  role: "customer" | "tailor" | "admin" | "system";
};
type Order = typeof schema.orders.$inferSelect;

/**
 * Allowed transitions and who may trigger them. Every change goes through `transition`.
 * Orders are created by the tailor straight into "accepted" (shown as "Order created") and paid offline, so the
 * tailor moves them on from there. "requested" and "paid" remain for orders placed before this flow.
 */
const TRANSITIONS: Partial<
  Record<OrderStatus, Partial<Record<OrderStatus, Actor["role"][]>>>
> = {
  requested: {
    accepted: ["tailor"],
    declined: ["tailor"],
    expired: ["system"],
    cancelled: ["customer", "admin"],
  },
  accepted: {
    fabric_received: ["tailor"],
    stitching: ["tailor"],
    paid: ["system"],
    cancelled: ["tailor", "admin"],
  },
  paid: {
    fabric_received: ["tailor"],
    stitching: ["tailor"],
    cancelled: ["customer", "tailor", "admin"],
  },
  fabric_received: { stitching: ["tailor"], cancelled: ["tailor", "admin"] },
  stitching: { ready: ["tailor"], cancelled: ["tailor", "admin"] },
  ready: { delivered: ["tailor"], cancelled: ["tailor", "admin"] },
  delivered: { completed: ["customer", "system"], disputed: ["customer"] },
  completed: { disputed: ["customer"] },
  disputed: { completed: ["admin"], refunded: ["admin"], stitching: ["admin"] },
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  requested: "Request sent",
  accepted: "Order created",
  declined: "Declined",
  expired: "Expired",
  paid: "Payment done",
  fabric_received: "Fabric received",
  stitching: "Stitching started",
  ready: "Ready",
  delivered: "Delivered / collected",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
  disputed: "Disputed",
};

const PAID_STATES: OrderStatus[] = [
  "paid",
  "fabric_received",
  "stitching",
  "ready",
  "delivered",
  "completed",
  "disputed",
];
export const isPaidState = (s: OrderStatus) => PAID_STATES.includes(s);

export type TransitionOpts = {
  note?: string;
  patch?: Partial<typeof schema.orders.$inferInsert>;
  /** For admin cancellations after stitching: how much to refund (default: full). */
  refundPaise?: number;
  /** Who caused a cancellation, for fee refund rules. */
  cancelledBy?: "customer" | "tailor" | "admin";
};

type Pending = (() => Promise<unknown>)[];

export async function transition(
  orderId: string,
  to: OrderStatus,
  actor: Actor,
  opts: TransitionOpts = {},
) {
  const after: Pending = [];
  const updated = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .for("update");
    if (!order) throw notFound("Order not found");
    if (actor.role === "customer" && order.customerId !== actor.id)
      throw forbidden();
    if (actor.role === "tailor" && order.tailorId !== actor.id)
      throw forbidden();

    const allowed = TRANSITIONS[order.status]?.[to];
    if (!allowed)
      throw conflict(
        `Cannot move order from "${STATUS_LABEL[order.status]}" to "${STATUS_LABEL[to]}"`,
      );
    if (!allowed.includes(actor.role))
      throw forbidden(`${actor.role} cannot set status "${STATUS_LABEL[to]}"`);

    // Status-specific guards
    if (to === "fabric_received" && order.fabricSource !== "customer")
      throw badRequest("Tailor supplies the fabric for this order");
    if (
      to === "stitching" &&
      ["accepted", "paid"].includes(order.status) &&
      order.fabricSource === "customer" &&
      order.kind === "order"
    ) {
      throw badRequest("Confirm fabric received first");
    }

    const now = new Date();
    const patch: Partial<typeof schema.orders.$inferInsert> = {
      ...opts.patch,
      status: to,
      updatedAt: now,
    };

    switch (to) {
      case "paid": {
        const [price] = await tx
          .select()
          .from(schema.tailorPrices)
          .where(
            and(
              eq(schema.tailorPrices.tailorId, order.tailorId),
              eq(schema.tailorPrices.garment, order.garment),
            ),
          );
        let days = price?.turnaroundDays ?? 7;
        if (order.addons.includes("rush"))
          days = Math.max(1, Math.ceil(days / 2));
        patch.paidAt = now;
        patch.dueDate = new Date(now.getTime() + days * 86400_000);
        break;
      }
      case "fabric_received":
        await releaseAdvance(tx, order, after);
        break;
      case "stitching":
        if (order.status !== "disputed") {
          patch.stitchingAt = now;
          if (order.fabricSource === "tailor" || order.kind === "alteration")
            await releaseAdvance(tx, order, after);
        }
        break;
      case "delivered":
        patch.deliveredAt = now;
        patch.autoConfirmAt = new Date(
          now.getTime() + RULES.autoConfirmHours * 3600_000,
        );
        patch.handoverOtp = null;
        break;
      case "completed":
        patch.completedAt = order.completedAt ?? now;
        await releaseBalance(tx, order, after);
        if (!order.completedAt)
          await tx
            .update(schema.tailorProfiles)
            .set({
              completedOrders: sql`${schema.tailorProfiles.completedOrders} + 1`,
              onTimeOrders: sql`${schema.tailorProfiles.onTimeOrders} + ${order.dueDate && order.deliveredAt && order.deliveredAt <= order.dueDate ? 1 : 0}`,
            })
            .where(eq(schema.tailorProfiles.userId, order.tailorId));
        break;
      case "cancelled":
        await handleCancellation(tx, order, actor, opts, after);
        break;
      case "refunded":
        await refund(tx, order, opts.refundPaise ?? order.totalPaise, after);
        await recoverAdvance(tx, order, "Order refunded after dispute");
        break;
    }

    const [u] = await tx
      .update(schema.orders)
      .set(patch)
      .where(eq(schema.orders.id, orderId))
      .returning();
    await tx.insert(schema.orderStatusHistory).values({
      orderId,
      fromStatus: order.status,
      toStatus: to,
      actorId: actor.id,
      actorRole: actor.role,
      note: opts.note,
    });
    queueNotifications(u!, to, opts, after);
    return u!;
  });
  // Side effects outside the transaction
  for (const fn of after)
    await fn().catch((e) => console.error("[order side effect]", e));
  return updated;
}

function queueNotifications(
  o: Order,
  to: OrderStatus,
  opts: TransitionOpts,
  after: Pending,
) {
  const code = o.code;
  switch (to) {
    case "accepted":
      after.push(() =>
        notify(o.customerId, "request_accepted", { code }, o.id),
      );
      break;
    case "declined":
      after.push(() =>
        notify(o.customerId, "request_declined", { code }, o.id),
      );
      break;
    case "expired":
      after.push(() => notify(o.customerId, "request_expired", { code }, o.id));
      break;
    case "paid":
      after.push(() => notify(o.customerId, "order_paid", { code }, o.id));
      after.push(() => notify(o.tailorId, "order_paid", { code }, o.id));
      after.push(() =>
        notify(
          o.customerId,
          "invoice",
          { code, amount: rupees(o.totalPaise) },
          o.id,
        ),
      );
      break;
    case "fabric_received":
      after.push(() =>
        notify(
          o.customerId,
          "status_update",
          {
            code,
            reason: o.fabricShortFlag
              ? "Your fabric is too short. Please check the chat"
              : "We received your fabric",
          },
          o.id,
        ),
      );
      break;
    case "stitching":
      after.push(() =>
        notify(
          o.customerId,
          "status_update",
          { code, reason: "Stitching started" },
          o.id,
        ),
      );
      break;
    case "ready":
      after.push(() => notify(o.customerId, "ready", { code }, o.id));
      break;
    case "delivered":
      after.push(() =>
        notify(
          o.customerId,
          "status_update",
          {
            code,
            reason: "Handed over. Please confirm receipt within 72 hours.",
          },
          o.id,
        ),
      );
      break;
    case "completed":
      after.push(() =>
        notify(
          o.customerId,
          "status_update",
          { code, reason: "Order completed. Please leave a review." },
          o.id,
        ),
      );
      break;
    case "cancelled":
      after.push(() =>
        notify(o.customerId, "cancelled", { code, reason: opts.note }, o.id),
      );
      after.push(() =>
        notify(o.tailorId, "cancelled", { code, reason: opts.note }, o.id),
      );
      break;
    case "refunded":
      after.push(() =>
        notify(
          o.customerId,
          "dispute",
          { code, reason: "Refund issued" },
          o.id,
        ),
      );
      break;
  }
}

// ---------- Money effects ----------

async function tailorProfile(tx: Tx, tailorId: string) {
  const [p] = await tx
    .select()
    .from(schema.tailorProfiles)
    .where(eq(schema.tailorProfiles.userId, tailorId));
  return p;
}

/** Orders paid offline to the tailor have no platform payment, so nothing is paid out or recovered. */
async function paidOnPlatform(tx: Tx, orderId: string) {
  const [p] = await tx
    .select({ id: schema.payments.id })
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.orderId, orderId),
        inArray(schema.payments.status, [
          "success",
          "partially_refunded",
          "refunded",
        ]),
      ),
    )
    .limit(1);
  return !!p;
}

async function existingPayout(
  tx: Tx,
  orderId: string,
  type: "advance" | "balance",
) {
  const [p] = await tx
    .select()
    .from(schema.payouts)
    .where(
      and(eq(schema.payouts.orderId, orderId), eq(schema.payouts.type, type)),
    );
  return p;
}

/** 25% of the tailor's price. Verified tailors only; capped for new tailors. */
async function releaseAdvance(tx: Tx, order: Order, after: Pending) {
  if (!(await paidOnPlatform(tx, order.id))) return;
  if (await existingPayout(tx, order.id, "advance")) return;
  const p = await tailorProfile(tx, order.tailorId);
  let amount = advanceOf(order.price.tailorTotalPaise);
  if ((p?.completedOrders ?? 0) < RULES.newTailorOrderCount)
    amount = Math.min(amount, RULES.newTailorAdvanceCapPaise);
  const verified = !!p?.verified;
  await tx.insert(schema.payouts).values({
    orderId: order.id,
    tailorId: order.tailorId,
    type: "advance",
    amountPaise: amount,
    status: verified ? "released" : "held",
    releasedAt: verified ? new Date() : null,
    note: verified ? "25% advance" : "Advance held: tailor not verified",
  });
  if (verified) {
    after.push(() =>
      payoutProvider.transfer({
        tailorId: order.tailorId,
        amountPaise: amount,
        upiId: p?.upiId,
        reference: `${order.code}-ADV`,
      }),
    );
    after.push(() =>
      notify(
        order.tailorId,
        "payout",
        { code: order.code, amount: rupees(amount) },
        order.id,
      ),
    );
  }
}

/** Remaining amount after delivery confirmation (also releases a held advance). */
async function releaseBalance(tx: Tx, order: Order, after: Pending) {
  if (!(await paidOnPlatform(tx, order.id))) return;
  if (await existingPayout(tx, order.id, "balance")) return;
  const p = await tailorProfile(tx, order.tailorId);
  const adv = await existingPayout(tx, order.id, "advance");
  let advancePaid = 0;
  if (adv?.status === "released") advancePaid = adv.amountPaise;
  if (adv?.status === "held")
    await tx
      .update(schema.payouts)
      .set({ status: "cancelled", note: "Merged into balance" })
      .where(eq(schema.payouts.id, adv.id));
  const amount = order.price.tailorTotalPaise - advancePaid;
  await tx.insert(schema.payouts).values({
    orderId: order.id,
    tailorId: order.tailorId,
    type: "balance",
    amountPaise: amount,
    status: "released",
    releasedAt: new Date(),
    note: "Balance after delivery confirmation",
  });
  after.push(() =>
    payoutProvider.transfer({
      tailorId: order.tailorId,
      amountPaise: amount,
      upiId: p?.upiId,
      reference: `${order.code}-BAL`,
    }),
  );
  after.push(() =>
    notify(
      order.tailorId,
      "payout",
      { code: order.code, amount: rupees(amount) },
      order.id,
    ),
  );
}

/** Claw back a released advance from the tailor's future payouts (negative ledger entry). */
async function recoverAdvance(tx: Tx, order: Order, note: string) {
  const adv = await existingPayout(tx, order.id, "advance");
  if (!adv) return;
  if (adv.status === "held") {
    await tx
      .update(schema.payouts)
      .set({ status: "cancelled", note })
      .where(eq(schema.payouts.id, adv.id));
    return;
  }
  if (adv.status !== "released") return;
  const bal = await existingPayout(tx, order.id, "balance");
  if (bal) {
    // Fully paid order refunded: recover everything paid out
    await tx
      .insert(schema.payouts)
      .values({
        orderId: order.id,
        tailorId: order.tailorId,
        type: "recovery",
        amountPaise: -(adv.amountPaise + bal.amountPaise),
        status: "released",
        releasedAt: new Date(),
        note,
      });
  } else {
    await tx
      .insert(schema.payouts)
      .values({
        orderId: order.id,
        tailorId: order.tailorId,
        type: "recovery",
        amountPaise: -adv.amountPaise,
        status: "released",
        releasedAt: new Date(),
        note,
      });
  }
}

async function refund(
  tx: Tx,
  order: Order,
  amountPaise: number,
  after: Pending,
) {
  const [pay] = await tx
    .select()
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.orderId, order.id),
        eq(schema.payments.status, "success"),
      ),
    );
  if (!pay || amountPaise <= 0) return;
  const amt = Math.min(amountPaise, pay.amountPaise - pay.refundedPaise);
  const refunded = pay.refundedPaise + amt;
  await tx
    .update(schema.payments)
    .set({
      refundedPaise: refunded,
      status: refunded >= pay.amountPaise ? "refunded" : "partially_refunded",
      updatedAt: new Date(),
    })
    .where(eq(schema.payments.id, pay.id));
  after.push(() => paymentProvider.refund(pay.providerRef, amt));
}

async function handleCancellation(
  tx: Tx,
  order: Order,
  actor: Actor,
  opts: TransitionOpts,
  after: Pending,
) {
  if (!isPaidState(order.status)) return; // nothing charged yet
  if (!(await paidOnPlatform(tx, order.id))) return; // paid offline: nothing to refund or recover
  const stitchingStarted = ["stitching", "ready"].includes(order.status);
  let refundAmount = order.totalPaise;
  if (
    actor.role === "admin" &&
    stitchingStarted &&
    opts.refundPaise !== undefined
  ) {
    // Partial refund based on work done; platform fee refundable only if tailor-caused
    refundAmount = opts.refundPaise;
  }
  await refund(tx, order, refundAmount, after);
  if (
    actor.role === "tailor" ||
    opts.cancelledBy === "tailor" ||
    refundAmount >= order.totalPaise
  ) {
    await recoverAdvance(
      tx,
      order,
      actor.role === "tailor"
        ? "Tailor cancelled — advance recovered"
        : "Order cancelled — advance recovered",
    );
  }
}

// ---------- Background jobs ----------

export async function expireStaleRequests() {
  const rows = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.status, "requested"),
        sql`${schema.orders.respondBy} < now()`,
      ),
    );
  for (const r of rows)
    await transition(
      r.id,
      "expired",
      { id: null, role: "system" },
      { note: "No response in 24h" },
    ).catch(() => {});
  return rows.length;
}

export async function autoConfirmDelivered() {
  const rows = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.status, "delivered"),
        sql`${schema.orders.autoConfirmAt} < now()`,
      ),
    );
  for (const r of rows)
    await transition(
      r.id,
      "completed",
      { id: null, role: "system" },
      { note: "Auto-confirmed after 72h" },
    ).catch(() => {});
  return rows.length;
}
