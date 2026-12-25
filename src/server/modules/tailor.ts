import { Router } from "../lib/router";
import { and, desc, eq, sum } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, notFound } from "../lib/http";
import { me } from "../lib/auth";
import { imageUrl } from "../lib/imageUrl";
import {
  ADDON_CODES,
  ALTERATION_CODES,
  GARMENT_CODES,
  MEASUREMENT_FIELDS,
  validateMeasurements,
  type Measurements,
} from "../lib/catalog";
import { phoneSchema } from "./auth";
import { quoteFor, quoteInputSchema } from "./quote";

/** Routes for a signed-in tailor managing their own shop. */
export const tailorRouter = new Router();

const paise = z.number().int().min(0).max(10_000_000);

tailorRouter.get(
  "/profile",
  h(async (req) => {
    const id = me(req).id;
    const [profile] = await db
      .select()
      .from(schema.tailorProfiles)
      .where(eq(schema.tailorProfiles.userId, id));
    if (!profile) throw notFound("Tailor profile not found");
    return {
      profile,
      missing: missingForSubmission(profile, await hasPrices(id)),
    };
  }),
);

const profileSchema = z
  .object({
    shopName: z.string().trim().min(2).max(80),
    about: z.string().max(1000).optional().nullable(),
    cityId: z.number().int(),
    districtId: z.number().int(),
    areaId: z.number().int(),
    address: z.string().trim().min(5).max(300),
    kycType: z.enum(["aadhaar", "pan"]),
    kycNumber: z.string().trim().min(8).max(20),
    upiId: z.string().trim().max(80).optional().nullable(),
    bankAccount: z.string().trim().max(30).optional().nullable(),
    bankIfsc: z.string().trim().max(15).optional().nullable(),
    shopPhotoUrl: imageUrl.optional().nullable(),
    portfolio: z.array(imageUrl).max(10),
    workingDays: z.array(z.number().int().min(0).max(6)),
    dailyOrderLimit: z.number().int().min(1).max(100),
    accepting: z.boolean().optional(),
  })
  .partial();

tailorRouter.put(
  "/profile",
  h(async (req) => {
    const body = profileSchema.parse(req.body);
    const id = me(req).id;
    const [current] = await db
      .select()
      .from(schema.tailorProfiles)
      .where(eq(schema.tailorProfiles.userId, id));
    if (!current) throw notFound();
    // Editing KYC/bank after approval sends the profile back for review
    const sensitive = ["kycNumber", "bankAccount", "upiId", "address"] as const;
    const needsReview =
      current.status === "approved" &&
      sensitive.some((k) => k in body && body[k] !== current[k]);
    const [profile] = await db
      .update(schema.tailorProfiles)
      .set({ ...body, ...(needsReview ? { status: "pending" as const } : {}) })
      .where(eq(schema.tailorProfiles.userId, id))
      .returning();
    return { profile, needsReview };
  }),
);

tailorRouter.post(
  "/submit",
  h(async (req) => {
    const id = me(req).id;
    const [p] = await db
      .select()
      .from(schema.tailorProfiles)
      .where(eq(schema.tailorProfiles.userId, id));
    if (!p) throw notFound();
    const missing = missingForSubmission(p, await hasPrices(id));
    if (missing.length) throw badRequest("Profile incomplete", { missing });
    if (p.status === "approved") return { profile: p };
    const [profile] = await db
      .update(schema.tailorProfiles)
      .set({ status: "pending", rejectionReason: null })
      .where(eq(schema.tailorProfiles.userId, id))
      .returning();
    return { profile };
  }),
);

async function hasPrices(id: string) {
  const rows = await db
    .select({ id: schema.tailorPrices.id })
    .from(schema.tailorPrices)
    .where(eq(schema.tailorPrices.tailorId, id))
    .limit(1);
  return rows.length > 0;
}

function missingForSubmission(
  p: typeof schema.tailorProfiles.$inferSelect,
  prices: boolean,
) {
  const m: string[] = [];
  if (!p.shopName) m.push("shopName");
  if (!p.cityId || !p.districtId || !p.areaId) m.push("location");
  if (!p.address) m.push("address");
  if (!p.kycType || !p.kycNumber) m.push("kyc");
  if (!p.upiId && !(p.bankAccount && p.bankIfsc)) m.push("payoutDetails");
  if (!p.shopPhotoUrl) m.push("shopPhoto");
  if (p.portfolio.length < 3) m.push("portfolio (3–5 photos)");
  if (!prices) m.push("priceList");
  return m;
}

// ---------- Price list ----------
tailorRouter.get(
  "/pricing",
  h(async (req) => {
    const id = me(req).id;
    const [prices, addons, fabrics, alterations] = await Promise.all([
      db
        .select()
        .from(schema.tailorPrices)
        .where(eq(schema.tailorPrices.tailorId, id)),
      db
        .select()
        .from(schema.tailorAddons)
        .where(eq(schema.tailorAddons.tailorId, id)),
      db
        .select()
        .from(schema.tailorFabrics)
        .where(eq(schema.tailorFabrics.tailorId, id)),
      db
        .select()
        .from(schema.alterationPrices)
        .where(eq(schema.alterationPrices.tailorId, id)),
    ]);
    return { prices, addons, fabrics, alterations };
  }),
);

const fieldKeys = MEASUREMENT_FIELDS.map((f) => f.key) as [string, ...string[]];
const pricingSchema = z.object({
  prices: z.array(
    z.object({
      garment: z.enum(GARMENT_CODES),
      basePricePaise: paise,
      turnaroundDays: z.number().int().min(1).max(60),
      active: z.boolean().default(true),
      surchargeRules: z
        .array(
          z.object({
            field: z.enum(fieldKeys),
            minCm: z.number().positive(),
            amountPaise: paise,
          }),
        )
        .max(10)
        .default([]),
    }),
  ),
  addons: z.array(z.object({ code: z.enum(ADDON_CODES), pricePaise: paise })),
  alterations: z.array(
    z.object({ code: z.enum(ALTERATION_CODES), pricePaise: paise }),
  ),
});

/** Replace the whole price list (garments, add-ons, alteration prices) atomically. */
tailorRouter.put(
  "/pricing",
  h(async (req) => {
    const body = pricingSchema.parse(req.body);
    const id = me(req).id;
    await db.transaction(async (tx) => {
      await tx
        .delete(schema.tailorPrices)
        .where(eq(schema.tailorPrices.tailorId, id));
      await tx
        .delete(schema.tailorAddons)
        .where(eq(schema.tailorAddons.tailorId, id));
      await tx
        .delete(schema.alterationPrices)
        .where(eq(schema.alterationPrices.tailorId, id));
      if (body.prices.length)
        await tx
          .insert(schema.tailorPrices)
          .values(body.prices.map((p) => ({ ...p, tailorId: id })));
      if (body.addons.length)
        await tx
          .insert(schema.tailorAddons)
          .values(body.addons.map((a) => ({ ...a, tailorId: id })));
      if (body.alterations.length)
        await tx
          .insert(schema.alterationPrices)
          .values(body.alterations.map((a) => ({ ...a, tailorId: id })));
    });
    return { ok: true };
  }),
);

// ---------- Fabric catalog ----------
const fabricSchema = z.object({
  name: z.string().trim().min(1).max(80),
  photoUrl: imageUrl.optional().nullable(),
  pricePerMeterPaise: paise,
  inStock: z.boolean().default(true),
  metersPerGarment: z.partialRecord(
    z.enum(GARMENT_CODES),
    z.number().positive().max(10),
  ),
  extraMetersLarge: z.number().min(0).max(5).default(0.5),
});

tailorRouter.post(
  "/fabrics",
  h(async (req) => {
    const [row] = await db
      .insert(schema.tailorFabrics)
      .values({ ...fabricSchema.parse(req.body), tailorId: me(req).id })
      .returning();
    return row;
  }),
);

tailorRouter.put(
  "/fabrics/:id",
  h(async (req) => {
    const [row] = await db
      .update(schema.tailorFabrics)
      .set(fabricSchema.partial().parse(req.body))
      .where(
        and(
          eq(schema.tailorFabrics.id, Number(req.params.id)),
          eq(schema.tailorFabrics.tailorId, me(req).id),
        ),
      )
      .returning();
    if (!row) throw notFound();
    return row;
  }),
);

tailorRouter.delete(
  "/fabrics/:id",
  h(async (req) => {
    // Soft delete: orders keep a snapshot, so we just mark it out of stock and unlink
    await db
      .update(schema.tailorFabrics)
      .set({ inStock: false, metersPerGarment: {} })
      .where(
        and(
          eq(schema.tailorFabrics.id, Number(req.params.id)),
          eq(schema.tailorFabrics.tailorId, me(req).id),
        ),
      );
    return { ok: true };
  }),
);

// ---------- Payouts ----------
tailorRouter.get(
  "/payouts",
  h(async (req) => {
    const id = me(req).id;
    const rows = await db
      .select({
        id: schema.payouts.id,
        type: schema.payouts.type,
        amountPaise: schema.payouts.amountPaise,
        status: schema.payouts.status,
        note: schema.payouts.note,
        createdAt: schema.payouts.createdAt,
        releasedAt: schema.payouts.releasedAt,
        orderCode: schema.orders.code,
        orderId: schema.orders.id,
      })
      .from(schema.payouts)
      .innerJoin(schema.orders, eq(schema.orders.id, schema.payouts.orderId))
      .where(eq(schema.payouts.tailorId, id))
      .orderBy(desc(schema.payouts.createdAt));
    const [released] = await db
      .select({ total: sum(schema.payouts.amountPaise) })
      .from(schema.payouts)
      .where(
        and(
          eq(schema.payouts.tailorId, id),
          eq(schema.payouts.status, "released"),
        ),
      );
    const [held] = await db
      .select({ total: sum(schema.payouts.amountPaise) })
      .from(schema.payouts)
      .where(
        and(eq(schema.payouts.tailorId, id), eq(schema.payouts.status, "held")),
      );
    return {
      payouts: rows,
      releasedPaise: Number(released?.total ?? 0),
      heldPaise: Number(held?.total ?? 0),
    };
  }),
);

// ---------- Orders the tailor adds ----------

/** Price preview for a new order, from this tailor's own price list. Paid offline, so no platform fee. */
tailorRouter.post(
  "/quote",
  h(async (req) => {
    const input = quoteInputSchema.parse(req.body);
    const v = validateMeasurements(
      input.measurements as Measurements,
      input.garment,
    );
    const { price } = await quoteFor(me(req).id, {
      ...input,
      fulfilment: "visit",
    });
    return {
      price: {
        ...price,
        platformFeePaise: 0,
        totalPaise: price.tailorTotalPaise + price.deliveryFeePaise,
      },
      errors: v.errors,
      warnings: v.warnings,
    };
  }),
);

/** Returning customer of this tailor: their name and the measurements from their latest order here. */
tailorRouter.get(
  "/customers/:phone",
  h(async (req) => {
    const parsed = phoneSchema.safeParse(String(req.params.phone));
    if (!parsed.success) return { customer: null };
    const [u] = await db
      .select()
      .from(schema.users)
      .where(
        and(
          eq(schema.users.phone, parsed.data),
          eq(schema.users.role, "customer"),
        ),
      );
    if (!u) return { customer: null };
    const [last] = await db
      .select({ measurements: schema.orders.measurements })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.customerId, u.id),
          eq(schema.orders.tailorId, me(req).id),
        ),
      )
      .orderBy(desc(schema.orders.createdAt))
      .limit(1);
    // Only a tailor who has stitched for this customer before gets their details back
    if (!last) return { customer: null };
    return { customer: { name: u.name, measurements: last.measurements } };
  }),
);
