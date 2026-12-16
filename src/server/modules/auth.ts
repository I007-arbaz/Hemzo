import { Router } from "../lib/router";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/index";
import { h, badRequest, HttpError } from "../lib/http";
import { authenticate, me } from "../lib/auth";
import { endSession, rotateSession, startSession } from "../lib/session";
import { env } from "../lib/env";
import { numericOtp, sha256 } from "../lib/ids";
import { messaging } from "../providers/messaging";

export const authRouter = new Router();

export const phoneSchema = z.string().transform((s) => s.replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, "")).pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"));

authRouter.post("/otp/request", h(async (req) => {
  const { phone } = z.object({ phone: phoneSchema }).parse(req.body);
  const [recent] = await db.select().from(schema.otpCodes).where(eq(schema.otpCodes.phone, phone)).orderBy(desc(schema.otpCodes.createdAt)).limit(1);
  if (recent && Date.now() - recent.createdAt.getTime() < 30_000) throw new HttpError(429, "Please wait 30 seconds before requesting another OTP");
  const code = env.otpDevCode ?? numericOtp(6);
  await db.insert(schema.otpCodes).values({ phone, codeHash: sha256(`${phone}:${code}`), expiresAt: new Date(Date.now() + 5 * 60_000) });
  await messaging.send("sms", phone, `Your Hemzo OTP is ${code}. Valid for 5 minutes.`);
  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.phone, phone)).limit(1);
  return { ok: true, isNew: !existing, devHint: env.otpDevCode ? `Dev mode: OTP is ${env.otpDevCode}` : undefined };
}));

authRouter.post("/otp/verify", h(async (req) => {
  const body = z.object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{4,6}$/),
    role: z.enum(["customer", "tailor"]).optional(),
    name: z.string().trim().min(1).max(80).optional(),
    language: z.enum(["en", "hi"]).optional(),
  }).parse(req.body);
  const [otp] = await db.select().from(schema.otpCodes)
    .where(and(eq(schema.otpCodes.phone, body.phone), isNull(schema.otpCodes.consumedAt)))
    .orderBy(desc(schema.otpCodes.createdAt)).limit(1);
  if (!otp || otp.expiresAt < new Date()) throw badRequest("OTP expired, request a new one");
  if (otp.attempts >= 5) throw badRequest("Too many attempts, request a new OTP");
  if (otp.codeHash !== sha256(`${body.phone}:${body.code}`)) {
    await db.update(schema.otpCodes).set({ attempts: otp.attempts + 1 }).where(eq(schema.otpCodes.id, otp.id));
    throw badRequest("Incorrect OTP");
  }
  await db.update(schema.otpCodes).set({ consumedAt: new Date() }).where(eq(schema.otpCodes.id, otp.id));

  let [user] = await db.select().from(schema.users).where(eq(schema.users.phone, body.phone));
  let isNew = false;
  if (!user) {
    isNew = true;
    [user] = await db.insert(schema.users).values({
      phone: body.phone, role: body.role ?? "customer", name: body.name, language: body.language ?? "en",
    }).returning();
    if (user!.role === "tailor") await db.insert(schema.tailorProfiles).values({ userId: user!.id });
  }
  if (user!.suspended) throw new HttpError(403, "Account suspended");
  await startSession(req, user!);
  return { user: publicUser(user!), isNew };
}));

/** Rotate the refresh cookie and issue a new access cookie. The client calls this after a 401. */
authRouter.post("/refresh", h(async (req) => ({ user: publicUser(await rotateSession(req)) })));

/** Revoke this device's session server-side and clear the cookies. Works even when already signed out. */
authRouter.post("/logout", h(async (req) => {
  await endSession(req);
  return { ok: true };
}));

authRouter.get("/me", authenticate, h(async (req) => {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, me(req).id));
  return { user: publicUser(u!) };
}));

authRouter.patch("/me", authenticate, h(async (req) => {
  const body = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    email: z.string().email().optional(),
    language: z.enum(["en", "hi"]).optional(),
  }).parse(req.body);
  const [u] = await db.update(schema.users).set(body).where(eq(schema.users.id, me(req).id)).returning();
  return { user: publicUser(u!) };
}));

function publicUser(u: typeof schema.users.$inferSelect) {
  return { id: u.id, phone: u.phone, name: u.name, email: u.email, role: u.role, language: u.language, loyaltyCreditsPaise: u.loyaltyCreditsPaise };
}
