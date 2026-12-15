"use client";

import { QueryClient, useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { api, ApiError, setUnauthorizedHandler } from "./api";

/**
 * Query keys are the API path, optionally followed by a JSON body for POST lookups:
 *   ["/orders"]                     → GET /api/orders
 *   ["/browse/tailors", { ...q }]   → POST /api/browse/tailors with that body
 * so invalidating ["/orders"] refreshes every query under that path.
 */
type ApiKey = readonly [path: string, body?: unknown];

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        queryFn: ({ queryKey, signal }) => {
          const [path, body] = queryKey as unknown as ApiKey;
          return api(path, body === undefined ? { signal } : { body, signal });
        },
        staleTime: 10_000,
        // Don't hammer the API on 4xx (validation, auth, not found) — those won't fix themselves.
        retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
      },
    },
  });
}

/** Query key of the signed-in user ({ user: null } when signed out). */
export const ME_KEY = ["/auth/me"] as const;
/** Public data that is the same for everyone and survives sign-out. */
const PUBLIC_KEYS = new Set(["/meta", "/meta/locations"]);

/** Forget the signed-in user and every private response (orders, chat, ...). AppShell then routes to /login. */
export function resetSession(qc: QueryClient) {
  qc.cancelQueries();
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] && !PUBLIC_KEYS.has(q.queryKey[0] as string) });
  qc.setQueryData(ME_KEY, { user: null });
}

let browserClient: QueryClient | undefined;
/** One client per browser tab; a fresh one per server render (never shared between users). */
export function getQueryClient() {
  if (typeof window === "undefined") return makeQueryClient();
  if (!browserClient) {
    browserClient = makeQueryClient();
    // Sessions used to be a token in localStorage; it is httpOnly cookies now, so drop any leftover.
    localStorage.removeItem("hemzo.token");
    // Refresh failed: if someone was signed in, their session has ended (expired, revoked or signed out
    // in another tab). Anonymous visitors also land here when /auth/me 401s, and nothing needs doing.
    setUnauthorizedHandler(() => {
      const client = browserClient!;
      if (client.getQueryData<{ user: unknown }>(ME_KEY)?.user) resetSession(client);
    });
  }
  return browserClient;
}

/** `useQuery` for an API path. Pass `body` for POST-based lookups; pass `null` as path to disable. */
export function useApi<T, TSelected = T>(
  path: string | null,
  {
    body,
    ...options
  }: { body?: unknown } & Omit<UseQueryOptions<T, ApiError, TSelected, readonly unknown[]>, "queryKey" | "queryFn"> = {},
) {
  return useQuery<T, ApiError, TSelected, readonly unknown[]>({
    ...options,
    queryKey: body === undefined ? [path ?? ""] : [path ?? "", body],
    enabled: path !== null && options.enabled !== false,
  });
}
