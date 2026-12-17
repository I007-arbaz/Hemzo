import { Router } from "../lib/router";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, conflict, notFound } from "../lib/http";
import { me, requireRole, type AuthUser } from "../lib/auth";
import {
  garment,
  validateMeasurements,
  type Measurements,
} from "../lib/catalog";
import { orderCode } from "../lib/ids";
import { imageUrl } from "../lib/imageUrl";
import { notify } from "../lib/notify";
import { checkMessage } from "../lib/chatFilter";
import { phoneSchema } from "./auth";
import { firstName, quoteFor, quoteInputSchema } from "./browse";
import { STATUS_LABEL, transition } from "./orderService";

export const ordersRouter = new Router();
type Order = typeof schema.orders.$inferSelect;

async function loadOrder(id: string, user: AuthUser) {
  const [o] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, id));
  if (!o) throw notFound("Order not found");
  if (user.role === "customer" && o.customerId !== user.id)
    throw notFound("Order not found");
  if (user.role === "tailor" && o.tailorId !== user.id)
    throw notFound("Order not found");
  return o;
}

/**
 * Role-aware serializer. The tailor created the order with the customer in front of them, so each side sees the
 * other's phone number while the order is live. The full shop address is never sent to customers.
 */
async function serialize(o: Order, viewer: AuthUser) {
  const [
    [tailor],
    [customer],
    history,
    [review],
    [dispute],
    children,
    payouts,
  ] = await Promise.all([
    db
      .select({
        p: schema.tailorProfiles,
        phone: schema.users.phone,
        area: schema.areas.name,
        pincode: schema.areas.pincode,
        city: schema.cities.name,
      })
      .from(schema.tailorProfiles)
      .innerJoin(
        schema.users,
        eq(schema.users.id, schema.tailorProfiles.userId),
      )
      .leftJoin(schema.areas, eq(schema.areas.id, schema.tailorProfiles.areaId))
      .leftJoin(
        schema.cities,
        eq(schema.cities.id, schema.tailorProfiles.cityId),
      )
      .where(eq(schema.tailorProfiles.userId, o.tailorId)),
    db.select().from(schema.users).where(eq(schema.users.id, o.customerId)),
    db
      .select()
      .from(schema.orderStatusHistory)
      .where(eq(schema.orderStatusHistory.orderId, o.id))
      .orderBy(asc(schema.orderStatusHistory.createdAt)),
    db.select().from(schema.reviews).where(eq(schema.reviews.orderId, o.id)),
    db
      .select()
      .from(schema.disputes)
      .where(eq(schema.disputes.orderId, o.id))
      .orderBy(desc(schema.disputes.createdAt))
      .limit(1),
    db
      .select({
        id: schema.orders.id,
        code: schema.orders.code,
        status: schema.orders.status,
        totalPaise: schema.orders.totalPaise,
      })
      .from(schema.orders)
      .where(eq(schema.orders.parentOrderId, o.id)),
    viewer.role === "customer"
      ? Promise.resolve([])
      : db
          .select()
          .from(schema.payouts)
          .where(eq(schema.payouts.orderId, o.id)),
  ]);
  const showContact = ![
    "cancelled",
    "refunded",
    "declined",
    "expired",
    "requested",
  ].includes(o.status);
  return {
    id: o.id,
    code: o.code,
    kind: o.kind,
    parentOrderId: o.parentOrderId,
    garment: o.garment,
    addons: o.addons,
    fabricSource: o.fabricSource,
    fabric: o.fabricSnapshot,
    fulfilment: o.fulfilment,
    measurementProfileName: o.measurementProfileName,
    measurements: o.measurements,
    notes: o.notes,
    photos: o.photos,
    price:
      viewer.role === "tailor"
        ? { ...o.price, platformFeePaise: undefined, totalPaise: undefined }
        : o.price,
    totalPaise: viewer.role === "tailor" ? undefined : o.totalPaise,
    status: o.status,
    statusLabel: STATUS_LABEL[o.status],
    respondBy: o.respondBy,
    dueDate: o.dueDate,
    paidAt: o.paidAt,
    paymentReceived: !!o.paidAt,
    deliveredAt: o.deliveredAt,
    completedAt: o.completedAt,
    autoConfirmAt: o.autoConfirmAt,
    fabricPhotoUrl: o.fabricPhotoUrl,
    fabricLengthCm: o.fabricLengthCm,
    fabricShortFlag: o.fabricShortFlag,
    createdAt: o.createdAt,
    tailor: tailor && {
      id: o.tailorId,
      shopName: tailor.p.shopName,
      area: tailor.area,
      pincode: tailor.pincode,
      city: tailor.city,
      ratingAvg: tailor.p.ratingAvg,
      verified: tailor.p.verified,
      ...(showContact || viewer.role === "admin"
        ? { phone: tailor.phone }
        : {}),
      // Customers never get the full shop address, only area and city
      ...(viewer.role === "customer" ? {} : { address: tailor.p.address }),
    },
    customer: customer && {
      firstName: firstName(customer.name),
      ...(viewer.role === "customer" ? {} : { name: customer.name }),
      ...((showContact && viewer.role === "tailor") || viewer.role === "admin"
        ? { phone: customer.phone }
        : {}),
    },
    history: history.map((h) => ({
      from: h.fromStatus,
      to: h.toStatus,
      label: STATUS_LABEL[h.toStatus],
      actorRole: h.actorRole,
      note: h.note,
      at: h.createdAt,
    })),
    review: review ?? null,
    dispute: dispute ?? null,
    alterations: children,
    payouts: payouts.map((p) => ({
      type: p.type,
      amountPaise: p.amountPaise,
      status: p.status,
      note: p.note,
      releasedAt: p.releasedAt,
    })),
    can: {
      review:
        viewer.role === "customer" &&
        o.status === "completed" &&
        !review &&
        o.kind === "order",
      markPaid:
        viewer.role === "tailor" &&
        !o.paidAt &&
        !["cancelled", "refunded", "declined", "expired", "requested"].includes(
          o.status,
        ),
    },
  };
}

// ---------- Create (tailor adds an order for their customer) ----------
const createSchema = quoteInputSchema.omit({ fulfilment: true }).extend({
  customer: z.object({
    name: z.string().trim().min(1).max(80),
    phone: phoneSchema,
  }),
  notes: z.string().max(1000).optional(),
  photos: z.array(imageUrl).max(5).default([]),
  /** YYYY-MM-DD. Defaults to today + the garment's turnaround (halved for rush). */
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** The customer already paid the tailor (cash/UPI). */
  paymentReceived: z.boolean().default(false),
});

/** Find the customer by phone, or create their account so they can sign in later with OTP and see the order. */
async function customerFor(name: string, phone: string) {
  const [existing] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.phone, phone));
  if (existing) {
    if (existing.role !== "customer")
      throw badRequest(
        "This mobile number belongs to a tailor or admin account",
      );
    if (existing.suspended)
      throw badRequest("This customer's account is suspended");
    if (!existing.name)
      await db
        .update(schema.users)
        .set({ name })
        .where(eq(schema.users.id, existing.id));
    return existing;
  }
  const [created] = await db
    .insert(schema.users)
    .values({ phone, name, role: "customer" })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [raced] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.phone, phone));
  return raced!;
}

ordersRouter.post(
  "/",
  requireRole("tailor"),
  h(async (req) => {
    const user = me(req);
    const body = createSchema.parse(req.body);
    const needs: readonly string[] = garment(body.garment)?.needs ?? [];
    const measurements = body.measurements as Record<string, number>;
    const v = validateMeasurements(measurements as Measurements, body.garment);
    if (v.errors.length)
      throw badRequest("Measurements incomplete for this garment", v);

    const [tp] = await db
      .select()
      .from(schema.tailorProfiles)
      .where(eq(schema.tailorProfiles.userId, user.id));
    if (!tp || tp.status === "suspended")
      throw badRequest("Your shop can't take orders right now");

    // Only the fields this garment needs are frozen into the order
    const frozen = Object.fromEntries(
      needs
        .filter((k) => measurements[k] !== undefined)
        .map((k) => [k, measurements[k]!]),
    );
    const quoted = await quoteFor(user.id, {
      ...body,
      measurements: frozen,
      fulfilment: "visit",
    });
    // Paid to the tailor directly: no platform fee
    const price = {
      ...quoted.price,
      platformFeePaise: 0,
      totalPaise: quoted.price.tailorTotalPaise + quoted.price.deliveryFeePaise,
    };
    const fabric = quoted.fabric;

    let dueDate: Date;
    if (body.dueDate) {
      dueDate = new Date(`${body.dueDate}T18:00:00+05:30`);
      if (
        Number.isNaN(dueDate.getTime()) ||
        dueDate.getTime() < Date.now() - 86400_000
      )
        throw badRequest("Delivery date can't be in the past");
    } else {
      const [row] = await db
        .select({ days: schema.tailorPrices.turnaroundDays })
        .from(schema.tailorPrices)
        .where(
          and(
            eq(schema.tailorPrices.tailorId, user.id),
            eq(schema.tailorPrices.garment, body.garment),
          ),
        );
      let days = row?.days ?? 7;
      if (body.addons.includes("rush" as never))
        days = Math.max(1, Math.ceil(days / 2));
      dueDate = new Date(Date.now() + days * 86400_000);
    }

    const customer = await customerFor(body.customer.name, body.customer.phone);
    const now = new Date();
    const [order] = await db
      .insert(schema.orders)
      .values({
        code: orderCode(),
        customerId: customer.id,
        tailorId: user.id,
        garment: body.garment,
        addons: body.addons,
        fabricSource: body.fabricSource,
        fabricId: fabric?.id,
        fabricSnapshot: fabric
          ? {
              name: fabric.name,
              pricePerMeterPaise: fabric.pricePerMeterPaise,
              meters: price.fabricMeters,
            }
          : null,
        fulfilment: "visit",
        measurementProfileName: body.customer.name,
        measurements: frozen,
        notes: body.notes,
        photos: body.photos,
        price,
        totalPaise: price.totalPaise,
        status: "accepted",
        dueDate,
        paidAt: body.paymentReceived ? now : null,
      })
      .returning();
    await db.insert(schema.orderStatusHistory).values({
      orderId: order!.id,
      toStatus: "accepted",
      actorId: user.id,
      actorRole: "tailor",
      note: body.paymentReceived
        ? "Order created · payment received"
        : "Order created",
    });
    await notify(
      customer.id,
      "order_created",
      { code: order!.code, shop: tp.shopName || "Your tailor" },
      order!.id,
    );
    return { order: await serialize(order!, user) };
  }),
);

ordersRouter.get(
  "/",
  h(async (req) => {
    const user = me(req);
    const status =
      typeof req.query.status === "string"
        ? req.query.status.split(",")
        : undefined;
    const conds = [
      user.role === "tailor"
        ? eq(schema.orders.tailorId, user.id)
        : eq(schema.orders.customerId, user.id),
    ];
    if (status?.length)
      conds.push(inArray(schema.orders.status, status as never[]));
    const rows = await db
      .select({
        o: schema.orders,
        shopName: schema.tailorProfiles.shopName,
        customerName: schema.users.name,
      })
      .from(schema.orders)
      .innerJoin(
        schema.tailorProfiles,
        eq(schema.tailorProfiles.userId, schema.orders.tailorId),
      )
      .innerJoin(schema.users, eq(schema.users.id, schema.orders.customerId))
      .where(and(...conds))
      .orderBy(desc(schema.orders.createdAt))
      .limit(200);
    return rows.map(({ o, shopName, customerName }) => ({
      id: o.id,
      code: o.code,
      kind: o.kind,
      garment: o.garment,
      status: o.status,
      statusLabel: STATUS_LABEL[o.status],
      totalPaise:
        user.role === "tailor" ? o.price.tailorTotalPaise : o.totalPaise,
      shopName, // The tailor entered this customer, so they see the full name
      customerFirstName:
        user.role === "tailor"
          ? (customerName ?? "Customer")
          : firstName(customerName),
      createdAt: o.createdAt,
      respondBy: o.respondBy,
      dueDate: o.dueDate,
      paymentReceived: !!o.paidAt,
    }));
  }),
);

ordersRouter.get(
  "/:id",
  h(async (req) => {
    const user = me(req);
    return serialize(await loadOrder(String(req.params.id), user), user);
  }),
);

// ---------- Status actions ----------
const act = (
  fn: (o: Order, user: AuthUser, body: unknown) => Promise<unknown>,
) =>
  h(async (req) => {
    const user = me(req);
    const o = await loadOrder(String(req.params.id), user);
    await fn(o, user, req.body ?? {});
    return serialize(await loadOrder(o.id, user), user);
  });

ordersRouter.post(
  "/:id/accept",
  requireRole("tailor"),
  act((o, u) => transition(o.id, "accepted", u)),
);
ordersRouter.post(
  "/:id/decline",
  requireRole("tailor"),
  act((o, u, b) =>
    transition(o.id, "declined", u, {
      note: z.object({ reason: z.string().max(300).optional() }).parse(b)
        .reason,
    }),
  ),
);

ordersRouter.post(
  "/:id/cancel",
  requireRole("customer", "tailor"),
  act((o, u, b) => {
    const { reason } = z
      .object({ reason: z.string().max(300).optional() })
      .parse(b);
    return transition(o.id, "cancelled", u, {
      note: reason ?? `Cancelled by ${u.role}`,
      cancelledBy: u.role as "customer" | "tailor",
    });
  }),
);

ordersRouter.post(
  "/:id/fabric-received",
  requireRole("tailor"),
  act((o, u, b) => {
    const body = z
      .object({
        photoUrl: imageUrl,
        lengthCm: z.number().positive().max(2000),
        tooShort: z.boolean().default(false),
      })
      .parse(b);
    return transition(o.id, "fabric_received", u, {
      patch: {
        fabricPhotoUrl: body.photoUrl,
        fabricLengthCm: body.lengthCm,
        fabricShortFlag: body.tooShort,
      },
      note: `${body.lengthCm} cm received${body.tooShort ? " — flagged too short" : ""}`,
    });
  }),
);

ordersRouter.post(
  "/:id/start-stitching",
  requireRole("tailor"),
  act(async (o, u) => {
    if (o.fabricShortFlag)
      throw conflict(
        "Fabric was flagged as too short. Resolve with the customer in chat, or cancel.",
      );
    return transition(o.id, "stitching", u);
  }),
);

ordersRouter.post(
  "/:id/clear-fabric-flag",
  requireRole("tailor"),
  act(async (o) => {
    await db
      .update(schema.orders)
      .set({ fabricShortFlag: false })
      .where(eq(schema.orders.id, o.id));
  }),
);

ordersRouter.post(
  "/:id/ready",
  requireRole("tailor"),
  act((o, u) => transition(o.id, "ready", u)),
);

/** Tailor hands the garment over at the shop. Starts the 72h auto-confirm clock. */
ordersRouter.post(
  "/:id/deliver",
  requireRole("tailor"),
  act((o, u) =>
    transition(o.id, "delivered", u, { note: "Handed over at the shop" }),
  ),
);

/** Customer paid the tailor directly (cash/UPI). Recorded only; no money moves through the platform. */
ordersRouter.post(
  "/:id/payment-received",
  requireRole("tailor"),
  act(async (o, u) => {
    if (o.paidAt) throw conflict("Payment is already marked as received");
    if (
      ["cancelled", "refunded", "declined", "expired", "requested"].includes(
        o.status,
      )
    )
      throw conflict("This order can't take a payment");
    await db
      .update(schema.orders)
      .set({ paidAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.orders.id, o.id));
    await db
      .insert(schema.orderStatusHistory)
      .values({
        orderId: o.id,
        fromStatus: o.status,
        toStatus: o.status,
        actorId: u.id,
        actorRole: "tailor",
        note: "Payment received",
      });
  }),
);

ordersRouter.post(
  "/:id/confirm",
  requireRole("customer"),
  act((o, u) =>
    transition(o.id, "completed", u, { note: "Customer confirmed receipt" }),
  ),
);

// ---------- Chat (in-app only, contact details blocked) ----------
ordersRouter.get(
  "/:id/messages",
  h(async (req) => {
    const user = me(req);
    const o = await loadOrder(String(req.params.id), user);
    const rows = await db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.orderId, o.id))
      .orderBy(asc(schema.messages.createdAt));
    return rows
      .filter(
        (m) => !m.blocked || m.senderId === user.id || user.role === "admin",
      )
      .map((m) => ({
        id: m.id,
        mine: m.senderId === user.id,
        fromRole:
          m.senderId === o.tailorId
            ? "tailor"
            : m.senderId === o.customerId
              ? "customer"
              : "admin",
        body:
          m.blocked && user.role !== "admin" && m.senderId !== user.id
            ? ""
            : m.body,
        blocked: m.blocked,
        blockReason: m.blockReason,
        createdAt: m.createdAt,
      }));
  }),
);

ordersRouter.post(
  "/:id/messages",
  h(async (req) => {
    const user = me(req);
    const o = await loadOrder(String(req.params.id), user);
    const { body } = z
      .object({ body: z.string().trim().min(1).max(1000) })
      .parse(req.body);
    const check = checkMessage(body);
    const [m] = await db
      .insert(schema.messages)
      .values({
        orderId: o.id,
        senderId: user.id,
        body,
        blocked: check.blocked,
        blockReason: check.reason,
      })
      .returning();
    if (check.blocked)
      return {
        blocked: true,
        reason: check.reason,
        message:
          "Sharing contact details or moving off the platform isn't allowed. Your fit guarantee and refunds only apply to in-app orders.",
      };
    const other = user.id === o.customerId ? o.tailorId : o.customerId;
    await db
      .insert(schema.notifications)
      .values({
        userId: other,
        event: "chat",
        channels: ["inapp"],
        title: `Message on ${o.code}`,
        body: body.slice(0, 120),
        orderId: o.id,
      });
    return { blocked: false, id: m!.id };
  }),
);

// ---------- Reviews ----------
ordersRouter.post(
  "/:id/review",
  requireRole("customer"),
  h(async (req) => {
    const user = me(req);
    const o = await loadOrder(String(req.params.id), user);
    if (o.status !== "completed" || o.kind !== "order")
      throw conflict("You can review only after confirming delivery");
    const s = z.number().int().min(1).max(5);
    const body = z
      .object({
        fit: s,
        quality: s,
        timeliness: s,
        comment: z.string().max(1000).optional(),
      })
      .parse(req.body);
    const overall =
      Math.round(((body.fit + body.quality + body.timeliness) / 3) * 10) / 10;
    await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.orderId, o.id));
      if (existing.length) throw conflict("Already reviewed");
      await tx
        .insert(schema.reviews)
        .values({
          orderId: o.id,
          customerId: user.id,
          tailorId: o.tailorId,
          ...body,
          overall,
        });
      const all = await tx
        .select({ overall: schema.reviews.overall })
        .from(schema.reviews)
        .where(eq(schema.reviews.tailorId, o.tailorId));
      const avg = all.reduce((s, r) => s + r.overall, 0) / all.length;
      await tx
        .update(schema.tailorProfiles)
        .set({ ratingAvg: avg, ratingCount: all.length })
        .where(eq(schema.tailorProfiles.userId, o.tailorId));
    });
    return { ok: true };
  }),
);

ordersRouter.post(
  "/:id/review/reply",
  requireRole("tailor"),
  h(async (req) => {
    const user = me(req);
    const o = await loadOrder(String(req.params.id), user);
    const { reply } = z
      .object({ reply: z.string().trim().min(1).max(1000) })
      .parse(req.body);
    const [r] = await db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.orderId, o.id));
    if (!r) throw notFound("No review yet");
    if (r.tailorReply) throw conflict("You can reply only once");
    await db
      .update(schema.reviews)
      .set({ tailorReply: reply, repliedAt: new Date() })
      .where(eq(schema.reviews.id, r.id));
    return { ok: true };
  }),
);

export { serialize as serializeOrder, loadOrder };
