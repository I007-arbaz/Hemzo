import { Router } from "../lib/router";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, conflict, notFound } from "../lib/http";
import { me } from "../lib/auth";
import { notify } from "../lib/notify";
import { loadOrder, serializeOrder } from "./orders";
import { autoConfirmDelivered, expireStaleRequests, STATUS_LABEL, transition } from "./orderService";
import { payoutProvider } from "../providers/payout";
import { deleteOldOtpCodes } from "../jobs/cleanup";

export const adminRouter = new Router();

// ---------- Tailors ----------
adminRouter.get("/tailors", h(async (req) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const rows = await db.select({ p: schema.tailorProfiles, phone: schema.users.phone, name: schema.users.name, suspended: schema.users.suspended, city: schema.cities.name, area: schema.areas.name, pincode: schema.areas.pincode })
    .from(schema.tailorProfiles)
    .innerJoin(schema.users, eq(schema.users.id, schema.tailorProfiles.userId))
    .leftJoin(schema.cities, eq(schema.cities.id, schema.tailorProfiles.cityId))
    .leftJoin(schema.areas, eq(schema.areas.id, schema.tailorProfiles.areaId))
    .where(status ? eq(schema.tailorProfiles.status, status as never) : undefined)
    .orderBy(desc(schema.tailorProfiles.createdAt));
  const blocked = await db.select({ senderId: schema.messages.senderId, n: sql<number>`count(*)::int` }).from(schema.messages).where(eq(schema.messages.blocked, true)).groupBy(schema.messages.senderId);
  return rows.map((r) => ({ ...r.p, phone: r.phone, ownerName: r.name, suspended: r.suspended, city: r.city, area: r.area, pincode: r.pincode, blockedMessages: blocked.find((b) => b.senderId === r.p.userId)?.n ?? 0 }));
}));

const tailorAction = (fn: (id: string, body: { reason?: string }) => Promise<void>) => h(async (req) => {
  const id = String(req.params.id);
  const body = z.object({ reason: z.string().max(500).optional() }).parse(req.body ?? {});
  const [p] = await db.select().from(schema.tailorProfiles).where(eq(schema.tailorProfiles.userId, id));
  if (!p) throw notFound();
  await fn(id, body);
  const [updated] = await db.select().from(schema.tailorProfiles).where(eq(schema.tailorProfiles.userId, id));
  return updated;
});

adminRouter.post("/tailors/:id/approve", tailorAction(async (id) => {
  await db.update(schema.tailorProfiles).set({ status: "approved", verified: true, rejectionReason: null }).where(eq(schema.tailorProfiles.userId, id));
  await notify(id, "tailor_status", { reason: "Your shop is approved and verified. You can now receive requests." });
}));
adminRouter.post("/tailors/:id/reject", tailorAction(async (id, b) => {
  if (!b.reason) throw badRequest("Give a reason");
  await db.update(schema.tailorProfiles).set({ status: "rejected", verified: false, rejectionReason: b.reason }).where(eq(schema.tailorProfiles.userId, id));
  await notify(id, "tailor_status", { reason: `Your application needs changes: ${b.reason}` });
}));
adminRouter.post("/tailors/:id/suspend", tailorAction(async (id, b) => {
  await db.update(schema.tailorProfiles).set({ status: "suspended", accepting: false, rejectionReason: b.reason }).where(eq(schema.tailorProfiles.userId, id));
  await notify(id, "tailor_status", { reason: `Your account is suspended. ${b.reason ?? ""}` });
}));
adminRouter.post("/tailors/:id/reinstate", tailorAction(async (id) => {
  await db.update(schema.tailorProfiles).set({ status: "approved", accepting: true, rejectionReason: null }).where(eq(schema.tailorProfiles.userId, id));
}));

// ---------- Orders ----------
adminRouter.get("/orders", h(async (req) => {
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status.split(",") : undefined;
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const conds = [];
  if (status) conds.push(inArray(schema.orders.status, status as never[]));
  if (q) conds.push(or(ilike(schema.orders.code, `%${q}%`), ilike(schema.tailorProfiles.shopName, `%${q}%`)));
  const rows = await db.select({ o: schema.orders, shopName: schema.tailorProfiles.shopName, customerPhone: schema.users.phone })
    .from(schema.orders)
    .innerJoin(schema.tailorProfiles, eq(schema.tailorProfiles.userId, schema.orders.tailorId))
    .innerJoin(schema.users, eq(schema.users.id, schema.orders.customerId))
    .where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.orders.createdAt)).limit(300);
  return rows.map(({ o, shopName, customerPhone }) => ({
    id: o.id, code: o.code, kind: o.kind, garment: o.garment, status: o.status, statusLabel: STATUS_LABEL[o.status], totalPaise: o.totalPaise,
    platformFeePaise: o.price.platformFeePaise, shopName, customerPhone, createdAt: o.createdAt,
  }));
}));

adminRouter.get("/orders/:id", h(async (req) => serializeOrder(await loadOrder(String(req.params.id), me(req)), me(req))));

adminRouter.post("/orders/:id/cancel", h(async (req) => {
  const body = z.object({ reason: z.string().min(3).max(500), refundPaise: z.number().int().min(0).optional(), cancelledBy: z.enum(["customer", "tailor", "admin"]).default("admin") }).parse(req.body);
  await transition(String(req.params.id), "cancelled", { id: me(req).id, role: "admin" }, { note: body.reason, refundPaise: body.refundPaise, cancelledBy: body.cancelledBy });
  return serializeOrder(await loadOrder(String(req.params.id), me(req)), me(req));
}));

// ---------- Disputes ----------
adminRouter.get("/disputes", h(async (req) => {
  const status = req.query.status === "resolved" ? "resolved" : "open";
  const rows = await db.select({ d: schema.disputes, code: schema.orders.code, measurements: schema.orders.measurements, garment: schema.orders.garment, totalPaise: schema.orders.totalPaise, shopName: schema.tailorProfiles.shopName })
    .from(schema.disputes)
    .innerJoin(schema.orders, eq(schema.orders.id, schema.disputes.orderId))
    .innerJoin(schema.tailorProfiles, eq(schema.tailorProfiles.userId, schema.orders.tailorId))
    .where(eq(schema.disputes.status, status)).orderBy(desc(schema.disputes.createdAt));
  return rows.map((r) => ({ ...r.d, orderCode: r.code, measurements: r.measurements, garment: r.garment, totalPaise: r.totalPaise, shopName: r.shopName }));
}));

adminRouter.post("/disputes/:id/resolve", h(async (req) => {
  const body = z.object({ outcome: z.enum(["tailor_fix", "refund", "rejected"]), note: z.string().min(3).max(1000), refundPaise: z.number().int().min(0).optional() }).parse(req.body);
  const [d] = await db.select().from(schema.disputes).where(eq(schema.disputes.id, String(req.params.id)));
  if (!d) throw notFound();
  if (d.status !== "open") throw conflict("Already resolved");
  const actor = { id: me(req).id, role: "admin" as const };
  // tailor_fix: back to stitching, free of charge. refund: money back + advance/balance recovered. rejected: customer's own measurement error → paid alteration route.
  if (body.outcome === "tailor_fix") await transition(d.orderId, "stitching", actor, { note: `Dispute: tailor to fix free. ${body.note}` });
  if (body.outcome === "refund") await transition(d.orderId, "refunded", actor, { note: body.note, refundPaise: body.refundPaise });
  if (body.outcome === "rejected") await transition(d.orderId, "completed", actor, { note: `Dispute rejected. ${body.note}` });
  await db.update(schema.disputes).set({ status: "resolved", outcome: body.outcome, resolutionNote: body.note, resolvedAt: new Date() }).where(eq(schema.disputes.id, d.id));
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, d.orderId));
  if (o) {
    await notify(o.customerId, "dispute", { code: o.code, reason: `Resolved: ${body.outcome.replace("_", " ")}. ${body.note}` }, o.id);
    await notify(o.tailorId, "dispute", { code: o.code, reason: `Resolved: ${body.outcome.replace("_", " ")}. ${body.note}` }, o.id);
  }
  return { ok: true };
}));

// ---------- Payouts ----------
adminRouter.get("/payouts", h(async (req) => {
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  const rows = await db.select({ p: schema.payouts, code: schema.orders.code, shopName: schema.tailorProfiles.shopName })
    .from(schema.payouts)
    .innerJoin(schema.orders, eq(schema.orders.id, schema.payouts.orderId))
    .innerJoin(schema.tailorProfiles, eq(schema.tailorProfiles.userId, schema.payouts.tailorId))
    .where(status ? eq(schema.payouts.status, status as never) : undefined).orderBy(desc(schema.payouts.createdAt)).limit(300);
  return rows.map((r) => ({ ...r.p, orderCode: r.code, shopName: r.shopName }));
}));

adminRouter.post("/payouts/:id/release", h(async (req) => {
  const [p] = await db.select().from(schema.payouts).where(eq(schema.payouts.id, String(req.params.id)));
  if (!p) throw notFound();
  if (!["held", "pending"].includes(p.status)) throw conflict("Payout is not held");
  const [t] = await db.select().from(schema.tailorProfiles).where(eq(schema.tailorProfiles.userId, p.tailorId));
  await db.update(schema.payouts).set({ status: "released", releasedAt: new Date(), note: `${p.note ?? ""} (released by admin)` }).where(eq(schema.payouts.id, p.id));
  if (p.amountPaise > 0) await payoutProvider.transfer({ tailorId: p.tailorId, amountPaise: p.amountPaise, upiId: t?.upiId, reference: `ADMIN-${p.id.slice(0, 8)}` });
  return { ok: true };
}));

adminRouter.post("/payouts/:id/hold", h(async (req) => {
  const [p] = await db.select().from(schema.payouts).where(eq(schema.payouts.id, String(req.params.id)));
  if (!p) throw notFound();
  if (p.status !== "pending") throw conflict("Only pending payouts can be held");
  await db.update(schema.payouts).set({ status: "held" }).where(eq(schema.payouts.id, p.id));
  return { ok: true };
}));

// ---------- Location master ----------
adminRouter.post("/locations/cities", h(async (req) => {
  const body = z.object({ name: z.string().trim().min(2), nameHi: z.string().optional() }).parse(req.body);
  const [row] = await db.insert(schema.cities).values(body).returning();
  return row;
}));
adminRouter.patch("/locations/cities/:id", h(async (req) => {
  const body = z.object({ name: z.string().trim().min(2).optional(), nameHi: z.string().optional(), active: z.boolean().optional() }).parse(req.body);
  const [row] = await db.update(schema.cities).set(body).where(eq(schema.cities.id, Number(req.params.id))).returning();
  return row;
}));
adminRouter.post("/locations/districts", h(async (req) => {
  const body = z.object({ cityId: z.number().int(), name: z.string().trim().min(2), nameHi: z.string().optional() }).parse(req.body);
  const [row] = await db.insert(schema.districts).values(body).returning();
  return row;
}));
adminRouter.post("/locations/areas", h(async (req) => {
  const body = z.object({ districtId: z.number().int(), name: z.string().trim().min(2), pincode: z.string().regex(/^\d{6}$/) }).parse(req.body);
  const [row] = await db.insert(schema.areas).values(body).returning();
  return row;
}));

// ---------- Anti-bypass monitoring ----------
adminRouter.get("/blocked-messages", h(async () => {
  const rows = await db.select({ m: schema.messages, code: schema.orders.code, phone: schema.users.phone, role: schema.users.role })
    .from(schema.messages)
    .innerJoin(schema.orders, eq(schema.orders.id, schema.messages.orderId))
    .innerJoin(schema.users, eq(schema.users.id, schema.messages.senderId))
    .where(eq(schema.messages.blocked, true)).orderBy(desc(schema.messages.createdAt)).limit(200);
  return rows.map((r) => ({ ...r.m, orderCode: r.code, senderPhone: r.phone, senderRole: r.role }));
}));

// ---------- Finance report ----------
adminRouter.get("/reports", h(async () => {
  const [pay] = await db.select({
    collected: sql<number>`coalesce(sum(${schema.payments.amountPaise}) filter (where ${schema.payments.status} in ('success','refunded','partially_refunded')), 0)::bigint`,
    refunded: sql<number>`coalesce(sum(${schema.payments.refundedPaise}), 0)::bigint`,
  }).from(schema.payments);
  const [fees] = await db.select({
    fees: sql<number>`coalesce(sum((${schema.orders.price}->>'platformFeePaise')::int), 0)::bigint`,
  }).from(schema.orders).where(inArray(schema.orders.status, ["paid", "fabric_received", "stitching", "ready", "delivered", "completed", "disputed"]));
  const payouts = await db.select({ type: schema.payouts.type, status: schema.payouts.status, total: sql<number>`sum(${schema.payouts.amountPaise})::bigint` })
    .from(schema.payouts).groupBy(schema.payouts.type, schema.payouts.status);
  const byStatus = await db.select({ status: schema.orders.status, n: sql<number>`count(*)::int` }).from(schema.orders).groupBy(schema.orders.status);
  const [tailors] = await db.select({
    pending: sql<number>`count(*) filter (where ${schema.tailorProfiles.status} = 'pending')::int`,
    approved: sql<number>`count(*) filter (where ${schema.tailorProfiles.status} = 'approved')::int`,
  }).from(schema.tailorProfiles);
  const [openDisputes] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.disputes).where(eq(schema.disputes.status, "open"));
  return {
    collectedPaise: Number(pay?.collected ?? 0), refundedPaise: Number(pay?.refunded ?? 0), platformFeesPaise: Number(fees?.fees ?? 0),
    payouts: payouts.map((p) => ({ ...p, total: Number(p.total) })), ordersByStatus: byStatus, tailors, openDisputes: openDisputes?.n ?? 0,
  };
}));

adminRouter.post("/jobs/run", h(async () => ({ expired: await expireStaleRequests(), autoConfirmed: await autoConfirmDelivered(), otpDeleted: await deleteOldOtpCodes() })));
