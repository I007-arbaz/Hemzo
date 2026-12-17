// The backend lives in this app (src/app/api/[...path]/route.ts), so calls are same-origin.
export const API_URL = "/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: any,
  ) {
    super(message);
  }
}

// Auth lives in httpOnly cookies (hemzo_at / hemzo_rt) that this code can't read: the browser attaches them.
// When a call returns 401 the access token has expired, so refresh it once and retry the call.

let onUnauthorized: (() => void) | null = null;
/** Called when the session is gone for good (refresh failed). */
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

/** Auth endpoints that must not trigger a refresh-and-retry themselves. */
const NO_REFRESH = ["/auth/otp/", "/auth/refresh", "/auth/logout"];

let refreshing: Promise<boolean> | null = null;
/** One refresh at a time: concurrent 401s all wait for the same POST /auth/refresh. */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(API_URL + "/auth/refresh", {
    method: "POST",
    credentials: "same-origin",
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const go = () =>
    fetch(API_URL + path, { ...init, credentials: "same-origin" });
  const res = await go();
  if (res.status !== 401 || NO_REFRESH.some((p) => path.startsWith(p)))
    return res;
  if (await refreshSession()) return go();
  onUnauthorized?.();
  return res;
}

function errorFrom(status: number, json: any) {
  const details = json.details;
  const msg = details?.errors?.length
    ? details.errors.join(". ")
    : details?.missing
      ? `${json.error}: ${details.missing.join(", ")}`
      : Array.isArray(details)
        ? details.map((d: any) => `${d.path}: ${d.message}`).join(". ")
        : json.error;
  return new ApiError(status, msg ?? "Something went wrong", details);
}

export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const res = await send(path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: { "content-type": "application/json" },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw errorFrom(res.status, json);
  return json as T;
}

export async function uploadImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await send("/uploads", { method: "POST", body: fd });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.error ?? "Upload failed");
  return json.url;
}
