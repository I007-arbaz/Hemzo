// Mounts every API module under /api and turns a Web Request into a Response.
import { env } from "./lib/env";
import { errorResponse, forbidden, HttpError, type ApiRequest, type Handler } from "./lib/http";
import { parseCookies } from "./lib/session";
import { Router, runChain } from "./lib/router";
import { authenticate, requireRole } from "./lib/auth";
import { authRouter } from "./modules/auth";
import { metaRouter } from "./modules/meta";
import { measurementsRouter } from "./modules/measurements";
import { tailorRouter } from "./modules/tailor";
import { browseRouter } from "./modules/browse";
import { ordersRouter } from "./modules/orders";
import { paymentsRouter } from "./modules/payments";
import { notificationsRouter } from "./modules/notifications";
import { adminRouter } from "./modules/admin";
import { uploadsRouter } from "./modules/uploads";

const health = new Router().get("/", () => ({ ok: true }));

const mounts: { prefix: string; middleware: Handler[]; router: Router }[] = [
  { prefix: "/health", middleware: [], router: health },
  { prefix: "/auth", middleware: [], router: authRouter },
  { prefix: "/meta", middleware: [], router: metaRouter },
  { prefix: "/browse", middleware: [], router: browseRouter },
  { prefix: "/payments", middleware: [], router: paymentsRouter },
  { prefix: "/uploads", middleware: [], router: uploadsRouter }, // POST authenticates itself; GET is public
  { prefix: "/measurements", middleware: [authenticate, requireRole("customer")], router: measurementsRouter },
  { prefix: "/tailor", middleware: [authenticate, requireRole("tailor")], router: tailorRouter },
  { prefix: "/orders", middleware: [authenticate], router: ordersRouter },
  { prefix: "/notifications", middleware: [authenticate], router: notificationsRouter },
  { prefix: "/admin", middleware: [authenticate, requireRole("admin")], router: adminRouter },
];

async function readBody(request: Request): Promise<{ body: unknown; file?: File }> {
  if (request.method === "GET" || request.method === "HEAD") return { body: undefined };
  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("multipart/form-data")) {
    const fd = await request.formData();
    const body: Record<string, unknown> = {};
    let file: File | undefined;
    for (const [k, v] of fd) {
      if (typeof v === "string") body[k] = v;
      else file ??= v;
    }
    return { body, file };
  }
  const text = await request.text();
  if (!text) return { body: undefined };
  try {
    return { body: JSON.parse(text) };
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const trustedOrigins = new Set([new URL(env.webUrl).origin]);

/**
 * CSRF guard for cookie auth. SameSite=Lax already keeps the cookies off cross-site POSTs; this also rejects
 * any state-changing request a browser marks as coming from another origin. Non-browser clients send no Origin.
 */
function checkOrigin(request: Request, url: URL, method: string) {
  if (SAFE_METHODS.has(method)) return;
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin && !trustedOrigins.has(origin)) throw forbidden("Cross-site request blocked");
}

function withHeaders(res: Response, extra: Headers) {
  extra.forEach((v, k) => res.headers.append(k, v));
  return res;
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const responseHeaders = new Headers();
  return withHeaders(await dispatch(request, responseHeaders), responseHeaders);
}

async function dispatch(request: Request, responseHeaders: Headers): Promise<Response> {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
    const method = request.method.toUpperCase();
    checkOrigin(request, url, method);

    for (const m of mounts) {
      if (path !== m.prefix && !path.startsWith(m.prefix + "/")) continue;
      const hit = m.router.match(method, path.slice(m.prefix.length) || "/");
      if (!hit) continue;

      const { body, file } = await readBody(request);
      const req: ApiRequest = {
        method,
        path,
        params: hit.params,
        query: Object.fromEntries(url.searchParams),
        body,
        file,
        headers: request.headers,
        cookies: parseCookies(request.headers.get("cookie")),
        responseHeaders,
      };
      const out = await runChain([...m.middleware, ...hit.handlers], req);
      if (out instanceof Response) return out;
      return out === undefined ? new Response(null, { status: 204 }) : Response.json(out);
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    return errorResponse(e);
  }
}
