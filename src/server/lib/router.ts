// Minimal Express-style router so route modules keep their shape: router.get("/orders/:id", mw, handler).
import type { ApiRequest, Handler } from "./http";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Route = { method: Method; pattern: RegExp; keys: string[]; handlers: Handler[] };

function compile(path: string) {
  const keys: string[] = [];
  const src = path
    .replace(/\/+$/, "")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/:(\w+)/g, (_m, k: string) => {
      keys.push(k);
      return "([^/]+)";
    });
  return { pattern: new RegExp(`^${src}/?$`), keys };
}

export class Router {
  private routes: Route[] = [];
  private add(method: Method, path: string, handlers: Handler[]) {
    this.routes.push({ method, ...compile(path), handlers });
    return this;
  }
  get = (path: string, ...hs: Handler[]) => this.add("GET", path, hs);
  post = (path: string, ...hs: Handler[]) => this.add("POST", path, hs);
  put = (path: string, ...hs: Handler[]) => this.add("PUT", path, hs);
  patch = (path: string, ...hs: Handler[]) => this.add("PATCH", path, hs);
  delete = (path: string, ...hs: Handler[]) => this.add("DELETE", path, hs);

  /** Returns the handler chain and params for this method + path, or null. */
  match(method: string, path: string): { handlers: Handler[]; params: Record<string, string> } | null {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.pattern.exec(path);
      if (!m) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]!)));
      return { handlers: r.handlers, params };
    }
    return null;
  }
}

/** Run handlers in order; the first one to return a value wins. */
export async function runChain(handlers: Handler[], req: ApiRequest): Promise<unknown> {
  for (const fn of handlers) {
    const out = await fn(req);
    if (out !== undefined) return out;
  }
  return undefined;
}
