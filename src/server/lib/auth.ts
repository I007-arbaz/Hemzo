import { eq } from "drizzle-orm";
import { HttpError, forbidden, type ApiRequest, type Handler } from "./http";
import { ACCESS_COOKIE, verifyAccessToken } from "./session";
import { db, schema } from "../db";

export type Role = "customer" | "tailor" | "admin";
export type AuthUser = { id: string; role: Role; phone: string; name: string | null };

/** Reads the access-token cookie. A 401 here tells the client to call POST /auth/refresh and retry. */
export const authenticate: Handler = async (req) => {
  const token = req.cookies[ACCESS_COOKIE];
  if (!token) throw new HttpError(401, "Not signed in");
  const payload = verifyAccessToken(token);
  if (!payload) throw new HttpError(401, "Session expired, please sign in again");
  // Re-read the user every request so suspension and deletion take effect immediately.
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, payload.sub));
  if (!u) throw new HttpError(401, "Account not found");
  if (u.suspended) throw forbidden("Account suspended");
  req.user = { id: u.id, role: u.role, phone: u.phone, name: u.name };
};

export const requireRole =
  (...roles: Role[]): Handler =>
  (req) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
  };

export function me(req: ApiRequest): AuthUser {
  if (!req.user) throw new HttpError(401, "Not signed in");
  return req.user;
}
