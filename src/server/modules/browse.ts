import { Router } from "../lib/router";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, notFound } from "../lib/http";
import {
  ADDON_CODES,
  GARMENT_CODES,
  MEASUREMENT_FIELDS,
  RULES,
  type Measurements,
} from "../lib/catalog";
import { computePrice } from "../lib/pricing";
import type { PriceBreakdown } from "../db/schema";

export const browseRouter = new Router();

const fieldKeys = MEASUREMENT_FIELDS.map((f) => f.key) as [string, ...string[]];
export const quoteInputSchema = z.object({
  garment: z.enum(GARMENT_CODES),
  measurements: z.partialRecord(z.enum(fieldKeys), z.number().positive()),
  addons: z.array(z.enum(ADDON_CODES)).default([]),
  fabricSource: z.enum(["customer", "tailor"]),
  fabricId: z.number().int().optional(),
  fulfilment: z.enum(["visit", "delivery"]).default("visit"),
});
export type QuoteInput = z.infer<typeof quoteInputSchema>;

/** Public-safe tailor card. NEVER include address, phone, KYC or bank details here. */
function publicTailor(
  p: typeof schema.tailorProfiles.$inferSelect,
  loc: {
    area?: string | null;
    district?: string | null;
    city?: string | null;
    pincode?: string | null;
  },
) {
  return {
    id: p.userId,
    shopName: p.shopName,
    about: p.about,
    shopPhotoUrl: p.shopPhotoUrl,
    portfolio: p.portfolio,
    area: loc.area,
    district: loc.district,
    city: loc.city,
    pincode: loc.pincode,
    ratingAvg: Math.round(p.ratingAvg * 10) / 10,
    ratingCount: p.ratingCount,
    completedOrders: p.completedOrders,
    onTimeRate: p.completedOrders
      ? Math.round((p.onTimeOrders / p.completedOrders) * 100)
      : null,
    verified: p.verified,
    isNew: p.completedOrders < RULES.newTailorOrderCount,
    workingDays: p.workingDays,
  };
}

/** Weighted mix of rating, completed orders and on-time rate, with a boost for new tailors. */
function rankScore(p: typeof schema.tailorProfiles.$inferSelect) {
  const rating = p.ratingCount ? p.ratingAvg / 5 : 0.6; // neutral prior until reviews arrive
  const volume = Math.min(p.completedOrders, 50) / 50;
  const onTime = p.completedOrders ? p.onTimeOrders / p.completedOrders : 0.8;
  const boost = p.completedOrders < RULES.newTailorOrderCount ? 0.15 : 0;
  return rating * 0.5 + volume * 0.3 + onTime * 0.2 + boost;
}

/** Compute the locked price for one tailor. Throws if the tailor can't take this order. */
export async function quoteFor(
  tailorId: string,
  input: QuoteInput,
): Promise<{
  price: PriceBreakdown;
  fabric: typeof schema.tailorFabrics.$inferSelect | null;
}> {
  const [price] = await db
    .select()
    .from(schema.tailorPrices)
    .where(
      and(
        eq(schema.tailorPrices.tailorId, tailorId),
        eq(schema.tailorPrices.garment, input.garment),
        eq(schema.tailorPrices.active, true),
      ),
    );
  if (!price) throw badRequest("This tailor doesn't stitch this garment");
  const addonRows = input.addons.length
    ? await db
        .select()
        .from(schema.tailorAddons)
        .where(
          and(
            eq(schema.tailorAddons.tailorId, tailorId),
            inArray(schema.tailorAddons.code, input.addons),
          ),
        )
    : [];
  if (addonRows.length !== input.addons.length)
    throw badRequest("This tailor doesn't offer some of the selected add-ons");
  let fabric: typeof schema.tailorFabrics.$inferSelect | null = null;
  if (input.fabricSource === "tailor") {
    if (!input.fabricId) throw badRequest("Choose a fabric");
    [fabric] = await db
      .select()
      .from(schema.tailorFabrics)
      .where(
        and(
          eq(schema.tailorFabrics.id, input.fabricId),
          eq(schema.tailorFabrics.tailorId, tailorId),
        ),
      );
    if (!fabric) throw badRequest("Fabric not found");
    if (!fabric.inStock) throw badRequest("This fabric is out of stock");
    if (!fabric.metersPerGarment[input.garment])
      throw badRequest("This fabric isn't offered for this garment");
  }
  return {
    fabric,
    price: computePrice({
      basePricePaise: price.basePricePaise,
      surchargeRules: price.surchargeRules,
      measurements: input.measurements as Measurements,
      addonPrices: addonRows.map((a) => ({
        code: a.code,
        pricePaise: a.pricePaise,
      })),
      fabric: fabric
        ? {
            pricePerMeterPaise: fabric.pricePerMeterPaise,
            meters: fabric.metersPerGarment[input.garment]!,
            extraMetersLarge: fabric.extraMetersLarge,
          }
        : null,
    }),
  };
}

const feedSchema = z.object({
  cityId: z.coerce.number().int().optional(),
  districtId: z.coerce.number().int().optional(),
});

/** Feed of approved tailors for customers to discover. Orders are added by the tailor at the shop. */
browseRouter.get(
  "/tailors",
  h(async (req) => {
    const q = feedSchema.parse(req.query);
    const conds = [
      eq(schema.tailorProfiles.status, "approved"),
      eq(schema.users.suspended, false),
    ];
    if (q.cityId) conds.push(eq(schema.tailorProfiles.cityId, q.cityId));
    if (q.districtId)
      conds.push(eq(schema.tailorProfiles.districtId, q.districtId));
    const rows = await db
      .select({
        p: schema.tailorProfiles,
        area: schema.areas.name,
        pincode: schema.areas.pincode,
        district: schema.districts.name,
        city: schema.cities.name,
      })
      .from(schema.tailorProfiles)
      .innerJoin(
        schema.users,
        eq(schema.users.id, schema.tailorProfiles.userId),
      )
      .leftJoin(schema.areas, eq(schema.areas.id, schema.tailorProfiles.areaId))
      .leftJoin(
        schema.districts,
        eq(schema.districts.id, schema.tailorProfiles.districtId),
      )
      .leftJoin(
        schema.cities,
        eq(schema.cities.id, schema.tailorProfiles.cityId),
      )
      .where(and(...conds));
    if (!rows.length) return { tailors: [] };
    const prices = await db
      .select()
      .from(schema.tailorPrices)
      .where(
        and(
          inArray(
            schema.tailorPrices.tailorId,
            rows.map((r) => r.p.userId),
          ),
          eq(schema.tailorPrices.active, true),
        ),
      );
    return {
      tailors: rows
        .map((r) => {
          const own = prices.filter((p) => p.tailorId === r.p.userId);
          return {
            ...publicTailor(r.p, r),
            accepting: r.p.accepting,
            garments: own.map((p) => p.garment),
            priceFromPaise: own.length
              ? Math.min(...own.map((p) => p.basePricePaise))
              : null,
            score: rankScore(r.p),
          };
        })
        .sort(
          (a, b) =>
            Number(b.accepting) - Number(a.accepting) || b.score - a.score,
        )
        .map(({ score: _s, ...t }) => t),
    };
  }),
);

/** Public tailor page: shop info, price list, fabrics, reviews. */
browseRouter.get(
  "/tailors/:id",
  h(async (req) => {
    const id = String(req.params.id);
    const [row] = await db
      .select({
        p: schema.tailorProfiles,
        area: schema.areas.name,
        pincode: schema.areas.pincode,
        district: schema.districts.name,
        city: schema.cities.name,
      })
      .from(schema.tailorProfiles)
      .leftJoin(schema.areas, eq(schema.areas.id, schema.tailorProfiles.areaId))
      .leftJoin(
        schema.districts,
        eq(schema.districts.id, schema.tailorProfiles.districtId),
      )
      .leftJoin(
        schema.cities,
        eq(schema.cities.id, schema.tailorProfiles.cityId),
      )
      .where(
        and(
          eq(schema.tailorProfiles.userId, id),
          eq(schema.tailorProfiles.status, "approved"),
        ),
      );
    if (!row) throw notFound("Tailor not found");
    const [prices, addons, fabrics, alterations, reviews] = await Promise.all([
      db
        .select()
        .from(schema.tailorPrices)
        .where(
          and(
            eq(schema.tailorPrices.tailorId, id),
            eq(schema.tailorPrices.active, true),
          ),
        ),
      db
        .select()
        .from(schema.tailorAddons)
        .where(eq(schema.tailorAddons.tailorId, id)),
      db
        .select()
        .from(schema.tailorFabrics)
        .where(
          and(
            eq(schema.tailorFabrics.tailorId, id),
            isNotNull(schema.tailorFabrics.name),
          ),
        ),
      db
        .select()
        .from(schema.alterationPrices)
        .where(eq(schema.alterationPrices.tailorId, id)),
      db
        .select({ r: schema.reviews, name: schema.users.name })
        .from(schema.reviews)
        .innerJoin(schema.users, eq(schema.users.id, schema.reviews.customerId))
        .where(eq(schema.reviews.tailorId, id))
        .orderBy(desc(schema.reviews.createdAt))
        .limit(30),
    ]);
    return {
      // Area/district/city only. The full shop address is never sent to customers
      tailor: { ...publicTailor(row.p, row), accepting: row.p.accepting },
      prices: prices.map((p) => ({
        garment: p.garment,
        basePricePaise: p.basePricePaise,
        turnaroundDays: p.turnaroundDays,
        surchargeRules: p.surchargeRules,
      })),
      addons: addons.map((a) => ({ code: a.code, pricePaise: a.pricePaise })),
      fabrics: fabrics
        .filter((f) => Object.keys(f.metersPerGarment).length)
        .map((f) => ({
          id: f.id,
          name: f.name,
          photoUrl: f.photoUrl,
          pricePerMeterPaise: f.pricePerMeterPaise,
          inStock: f.inStock,
          metersPerGarment: f.metersPerGarment,
          extraMetersLarge: f.extraMetersLarge,
        })),
      alterations: alterations.map((a) => ({
        code: a.code,
        pricePaise: a.pricePaise,
      })),
      reviews: reviews.map(({ r, name }) => ({
        id: r.id,
        fit: r.fit,
        quality: r.quality,
        timeliness: r.timeliness,
        overall: r.overall,
        comment: r.comment,
        tailorReply: r.tailorReply,
        createdAt: r.createdAt,
        customerFirstName: firstName(name),
      })),
    };
  }),
);

export function firstName(name: string | null | undefined) {
  return (name ?? "Customer").trim().split(/\s+/)[0] ?? "Customer";
}
