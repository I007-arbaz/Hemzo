import { Router } from "../lib/router";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, forbidden, notFound } from "../lib/http";
import { authenticate, me } from "../lib/auth";
import { mockPayments, paymentProvider } from "../providers/payment";
import { transition } from "./orderService";

export const paymentsRouter = new Router();

/** Confirm a payment by asking the gateway server-side. Idempotent. */
export async function reconcilePayment(providerRef: string) {
  const [pay] = await db.select().from(schema.payments).where(eq(schema.payments.providerRef, providerRef));
  if (!pay) throw notFound("Payment not found");
  if (pay.status === "success") return { status: "success" as const, orderId: pay.orderId };
  const { status, raw } = await paymentProvider.getStatus(providerRef);
  if (status === "pending") return { status, orderId: pay.orderId };
  await db.update(schema.payments).set({ status: status === "success" ? "success" : "failed", raw: raw as object, updatedAt: new Date() }).where(eq(schema.payments.id, pay.id));
  if (status === "success") {
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, pay.orderId));
    if (o?.status === "accepted") await transition(o.id, "paid", { id: null, role: "system" }, { note: `Paid via ${pay.provider}` });
    else if (o) {
      // Paid after the order moved on (e.g. cancelled): refund automatically
      await paymentProvider.refund(providerRef, pay.amountPaise);
      await db.update(schema.payments).set({ status: "refunded", refundedPaise: pay.amountPaise }).where(eq(schema.payments.id, pay.id));
    }
  }
  return { status, orderId: pay.orderId };
}

paymentsRouter.post("/verify", authenticate, h(async (req) => {
  const { providerRef } = z.object({ providerRef: z.string() }).parse(req.body);
  const [pay] = await db.select().from(schema.payments).where(eq(schema.payments.providerRef, providerRef));
  if (!pay) throw notFound();
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, pay.orderId));
  if (o?.customerId !== me(req).id) throw forbidden();
  return reconcilePayment(providerRef);
}));

/** Mock checkout page calls this to simulate the gateway result. Disabled unless PAYMENT_PROVIDER=mock. */
paymentsRouter.post("/mock/complete", authenticate, h(async (req) => {
  if (paymentProvider.name !== "mock") throw badRequest("Mock payments disabled");
  const { providerRef, outcome } = z.object({ providerRef: z.string(), outcome: z.enum(["success", "failed"]) }).parse(req.body);
  const [pay] = await db.select().from(schema.payments).where(eq(schema.payments.providerRef, providerRef));
  if (!pay) throw notFound();
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, pay.orderId));
  if (o?.customerId !== me(req).id) throw forbidden();
  mockPayments.setOutcome(providerRef, outcome);
  return reconcilePayment(providerRef);
}));

/** Gateway server-to-server callback (PhonePe). Verify signature here once integrated. */
paymentsRouter.post("/webhook/:provider", h(async (req) => {
  const ref = (req.body?.providerRef ?? req.body?.merchantTransactionId) as string | undefined;
  if (!ref) throw badRequest("Missing reference");
  return reconcilePayment(ref);
}));
