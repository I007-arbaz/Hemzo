import { ZodError, type ZodType } from "zod";
import type { AuthUser } from "./auth";

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (m: string, d?: unknown) => new HttpError(400, m, d);
export const forbidden = (m = "Forbidden") => new HttpError(403, m);
export const notFound = (m = "Not found") => new HttpError(404, m);
export const conflict = (m: string) => new HttpError(409, m);

/** Framework-neutral request handed to every handler (replaces Express `req`). */
export type ApiRequest = {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Headers;
  /** First file of a multipart body, if any. */
  file?: File;
  /** Cookies sent with the request. */
  cookies: Record<string, string>;
  /** Headers added to whatever response this request produces (e.g. Set-Cookie), errors included. */
  responseHeaders: Headers;
  user?: AuthUser;
};

/**
 * A handler or middleware. Middleware returns undefined (or mutates `req`) and lets the chain continue;
 * the first handler to return a value ends the chain. A `Response` is sent as-is; anything else as JSON.
 */
export type Handler = (req: ApiRequest) => unknown | Promise<unknown>;

/** Kept so route modules read the same as before; the router already awaits and catches. */
export const h = (fn: Handler): Handler => fn;

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  return schema.parse(data);
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ZodError) {
    return Response.json(
      { error: "Validation failed", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  if (err instanceof HttpError) return Response.json({ error: err.message, details: err.details }, { status: err.status });
  console.error(err);
  return Response.json({ error: "Internal server error" }, { status: 500 });
}
