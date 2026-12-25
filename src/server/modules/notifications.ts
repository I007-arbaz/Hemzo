import { Router } from "../lib/router";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "../db/index";
import { h } from "../lib/http";
import { me } from "../lib/auth";
import { withoutShopName } from "../lib/notify";

export const notificationsRouter = new Router();

notificationsRouter.get(
  "/",
  h(async (req) => {
    const user = me(req);
    const rows = await db
      .select({
        n: schema.notifications,
        code: schema.orders.code,
        language: schema.users.language,
      })
      .from(schema.notifications)
      .innerJoin(schema.users, eq(schema.users.id, schema.notifications.userId))
      .leftJoin(
        schema.orders,
        eq(schema.orders.id, schema.notifications.orderId),
      )
      .where(eq(schema.notifications.userId, user.id))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(50);
    return rows.map(({ n, code, language }) =>
      user.role === "customer" ? withoutShopName(n, code, language) : n,
    );
  }),
);

notificationsRouter.post(
  "/read-all",
  h(async (req) => {
    await db
      .update(schema.notifications)
      .set({ read: true })
      .where(
        and(
          eq(schema.notifications.userId, me(req).id),
          eq(schema.notifications.read, false),
        ),
      );
    return { ok: true };
  }),
);
