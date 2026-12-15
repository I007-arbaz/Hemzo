// Cookie sessions: a short-lived JWT access token plus a rotating, server-stored refresh token.
// Both live in httpOnly cookies, so page JavaScript (and any XSS) can never read them.
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "./env";
import { HttpError, type ApiRequest } from "./http";
import { sha256 } from "./ids";
import type { Role } from "./auth";

export const ACCESS_COOKIE = "hemzo_at";
export const REFRESH_COOKIE = "hemzo_rt";

const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_S = 30 * 24 * 60 * 60;
/** A just-rotated refresh token is still accepted this long, so two tabs refreshing at once don't log out. */
const ROTATION_GRACE_MS = 30_000;

const secure = env.webUrl.startsWith("https://");

function serialize(name: string, value: string, { path, maxAge }: { path: string; maxAge: number }) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

// The access token goes to every API route; the refresh token only to /api/auth (refresh + logout).
const setAccess = (req: ApiRequest, token: string, maxAge = ACCESS_TTL_S) =>
  req.responseHeaders.append("set-cookie", serialize(ACCESS_COOKIE, token, { path: "/api", maxAge }));
const setRefresh = (req: ApiRequest, token: string, maxAge = REFRESH_TTL_S) =>
  req.responseHeaders.append("set-cookie", serialize(REFRESH_COOKIE, token, { path: "/api/auth", maxAge }));

export function clearSessionCookies(req: ApiRequest) {
  setAccess(req, "", 0);
  setRefresh(req, "", 0);
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header?.split(";") ?? []) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) {
      try {
        out[k] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        /* ignore malformed cookie */
      }
    }
  }
  return out;
}

export function verifyAccessToken(token: string): { sub: string; role: Role } | null {
  try {
    return jwt.verify(token, env.jwtSecret) as { sub: string; role: Role };
  } catch {
    return null;
  }
}

async function issue(req: ApiRequest, user: { id: string; role: Role }, familyId: string) {
  const refresh = crypto.randomBytes(32).toString("base64url");
  await db.insert(schema.refreshTokens).values({
    userId: user.id,
    familyId,
    tokenHash: sha256(refresh),
    expiresAt: new Date(Date.now() + REFRESH_TTL_S * 1000),
    userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  setAccess(req, jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: ACCESS_TTL_S }));
  setRefresh(req, refresh);
}

/** Start a new session (sign-in): a fresh refresh-token family. */
export const startSession = (req: ApiRequest, user: { id: string; role: Role }) => issue(req, user, crypto.randomUUID());

const revokeFamily = (familyId: string) =>
  db.update(schema.refreshTokens).set({ revokedAt: new Date() })
    .where(and(eq(schema.refreshTokens.familyId, familyId), isNull(schema.refreshTokens.revokedAt)));

/** Exchange the refresh cookie for a new access + refresh pair. Throws 401 (and clears cookies) when it can't. */
export async function rotateSession(req: ApiRequest) {
  const fail = (msg: string) => {
    clearSessionCookies(req);
    return new HttpError(401, msg);
  };
  const raw = req.cookies[REFRESH_COOKIE];
  if (!raw) throw fail("Not signed in");

  const [row] = await db.select().from(schema.refreshTokens).where(eq(schema.refreshTokens.tokenHash, sha256(raw)));
  if (!row || row.revokedAt || row.expiresAt < new Date()) throw fail("Session expired, please sign in again");

  // Mark it rotated atomically, so only one concurrent request "wins" the rotation.
  const now = new Date();
  const [won] = await db.update(schema.refreshTokens).set({ rotatedAt: now })
    .where(and(eq(schema.refreshTokens.id, row.id), isNull(schema.refreshTokens.rotatedAt))).returning();
  if (!won) {
    const rotatedAt = row.rotatedAt ?? now;
    if (now.getTime() - rotatedAt.getTime() > ROTATION_GRACE_MS) {
      // An old token came back long after it was replaced: likely stolen. End every session in this family.
      await revokeFamily(row.familyId);
      throw fail("Session expired, please sign in again");
    }
    // Within the grace window (e.g. a second tab refreshing at the same moment): issue another pair below.
  }

  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, row.userId));
  if (!user) throw fail("Account not found");
  if (user.suspended) {
    await revokeFamily(row.familyId);
    throw fail("Account suspended");
  }
  await issue(req, user, row.familyId);
  return user;
}

/** Sign out: revoke this device's refresh-token family and clear both cookies. Always succeeds. */
export async function endSession(req: ApiRequest) {
  const raw = req.cookies[REFRESH_COOKIE];
  if (raw) {
    const [row] = await db.select().from(schema.refreshTokens).where(eq(schema.refreshTokens.tokenHash, sha256(raw)));
    if (row) await revokeFamily(row.familyId);
  }
  clearSessionCookies(req);
}
