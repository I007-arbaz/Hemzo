import { Router } from "../lib/router";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, notFound } from "../lib/http";
import { me } from "../lib/auth";
import { MEASUREMENT_FIELDS, validateMeasurements, type Measurements } from "../lib/catalog";

export const measurementsRouter = new Router();

const keys = MEASUREMENT_FIELDS.map((f) => f.key) as [string, ...string[]];
// partialRecord: a profile only needs the fields the garment uses (z.record with enum keys requires all of them in Zod 4)
const valuesSchema = z.partialRecord(z.enum(keys), z.number().positive()).transform((v) => v as Record<string, number>);
const bodySchema = z.object({ name: z.string().trim().min(1).max(40), values: valuesSchema });

measurementsRouter.post("/validate", h(async (req) => {
  const { values, garment } = z.object({ values: valuesSchema, garment: z.string().optional() }).parse(req.body);
  return validateMeasurements(values as Measurements, garment);
}));

measurementsRouter.get("/", h(async (req) =>
  db.select().from(schema.measurementProfiles).where(eq(schema.measurementProfiles.userId, me(req).id)).orderBy(desc(schema.measurementProfiles.updatedAt))));

measurementsRouter.post("/", h(async (req) => {
  const body = bodySchema.parse(req.body);
  const v = validateMeasurements(body.values as Measurements);
  if (v.errors.length) throw badRequest("Invalid measurements", v);
  const [row] = await db.insert(schema.measurementProfiles).values({ userId: me(req).id, ...body }).returning();
  return { profile: row, warnings: v.warnings };
}));

measurementsRouter.put("/:id", h(async (req) => {
  const body = bodySchema.parse(req.body);
  const v = validateMeasurements(body.values as Measurements);
  if (v.errors.length) throw badRequest("Invalid measurements", v);
  const [row] = await db.update(schema.measurementProfiles).set({ ...body, updatedAt: new Date() })
    .where(and(eq(schema.measurementProfiles.id, String(req.params.id)), eq(schema.measurementProfiles.userId, me(req).id))).returning();
  if (!row) throw notFound();
  return { profile: row, warnings: v.warnings };
}));

measurementsRouter.delete("/:id", h(async (req) => {
  await db.delete(schema.measurementProfiles)
    .where(and(eq(schema.measurementProfiles.id, String(req.params.id)), eq(schema.measurementProfiles.userId, me(req).id)));
  return { ok: true };
}));
