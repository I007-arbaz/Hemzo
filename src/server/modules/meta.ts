import { Router } from "../lib/router";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "../db/index";
import { h } from "../lib/http";
import { ADDONS, ALTERATION_TYPES, GARMENTS, MEASUREMENT_FIELDS, RULES } from "../lib/catalog";
import { env } from "../lib/env";

export const metaRouter = new Router();

metaRouter.get("/", h(async () => ({
  garments: GARMENTS, measurementFields: MEASUREMENT_FIELDS, addons: ADDONS, alterationTypes: ALTERATION_TYPES,
  rules: { ...RULES, platformFeePercent: env.platformFeePercent },
})));

metaRouter.get("/locations", h(async () => {
  const cities = await db.select().from(schema.cities).where(eq(schema.cities.active, true)).orderBy(asc(schema.cities.name));
  const districts = await db.select().from(schema.districts).orderBy(asc(schema.districts.name));
  const areas = await db.select().from(schema.areas).orderBy(asc(schema.areas.name));
  return {
    cities: cities.map((c) => ({
      ...c,
      districts: districts.filter((d) => d.cityId === c.id).map((d) => ({ ...d, areas: areas.filter((a) => a.districtId === d.id) })),
    })),
  };
}));
