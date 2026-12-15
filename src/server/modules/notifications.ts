import { Router } from "../lib/router";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "../db/index";
import { h } from "../lib/http";
import { me } from "../lib/auth";

export const notificationsRouter = new Router();

notificationsRouter.get("/", h(async (req) =>
  db.select().from(schema.notifications).where(eq(schema.notifications.userId, me(req).id)).orderBy(desc(schema.notifications.createdAt)).limit(50)));

notificationsRouter.post("/read-all", h(async (req) => {
  await db.update(schema.notifications).set({ read: true }).where(and(eq(schema.notifications.userId, me(req).id), eq(schema.notifications.read, false)));
  return { ok: true };
}));
