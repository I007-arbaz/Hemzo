import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { badRequest } from "../lib/http";
import {
  ADDON_CODES,
  GARMENT_CODES,
  MEASUREMENT_FIELDS,
  type Measurements,
} from "../lib/catalog";
import { computePrice } from "../lib/pricing";
import type { PriceBreakdown } from "../db/schema";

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

export function firstName(name: string | null | undefined) {
  return (name ?? "Customer").trim().split(/\s+/)[0] ?? "Customer";
}
