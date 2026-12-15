"use client";

import { createContext, use, useCallback, useContext, useMemo, useState } from "react";
import { browser } from "react-dom";
import { useRouter } from "next/navigation";
import { QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { getQueryClient, ME_KEY, resetSession, useApi } from "@/lib/query";
import { dictionaries, STATUS_HI, type DictKey } from "@/lib/i18n";
import type { City, Lang, Meta, Role, User } from "@/lib/types";

type Ctx = {
  user: User | null;
  ready: boolean;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: DictKey) => string;
  /** Pick the en/hi variant from an object like { en, hi } */
  L: (o: { en: string; hi: string } | undefined | null) => string;
  statusLabel: (status: string, fallback?: string) => string;
  signIn: (user: User) => void;
  signOut: () => void;
  refreshUser: () => Promise<void>;
  meta: Meta | null;
  cities: City[];
};

const AppCtx = createContext<Ctx | null>(null);

export const homeFor = (role: Role) =>
  role === "tailor" ? "/tailor" : role === "admin" ? "/admin" : "/customer";

const LANG_KEY = "hemzo.lang";

/** Persist the language and reflect it on <html lang>. Called wherever the language changes. */
function applyLang(l: Lang) {
  localStorage.setItem(LANG_KEY, l);
  document.documentElement.lang = l;
  return l;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  // Session and language live in localStorage, so this subtree renders only in the browser.
  use(browser("Session is stored in localStorage"));
  return (
    <QueryClientProvider client={getQueryClient()}>
      <AppState>{children}</AppState>
    </QueryClientProvider>
  );
}

function AppState({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [lang, setLangState] = useState<Lang>(() => applyLang((localStorage.getItem(LANG_KEY) as Lang) || "en"));

  // The session cookies are httpOnly, so the only way to know who is signed in is to ask. 401 = signed out
  // (api() has already tried a refresh by then).
  const me = useQuery<{ user: User | null }>({
    queryKey: ME_KEY,
    queryFn: ({ signal }) =>
      api<{ user: User }>("/auth/me", { signal }).catch((e) => {
        if (e instanceof ApiError && e.status === 401) return { user: null };
        throw e;
      }),
    staleTime: Infinity,
    retry: false,
  });
  const meta = useApi<Meta>("/meta", { staleTime: Infinity });
  const locations = useApi<{ cities: City[] }>("/meta/locations", { staleTime: Infinity });

  const user = me.data?.user ?? null;
  const ready = !me.isPending && !meta.isPending && !locations.isPending;

  const signOut = useCallback(() => {
    // Revoke the session server-side (clears the cookies), then drop everything cached for this user.
    api("/auth/logout", { method: "POST" })
      .catch(() => {})
      .finally(() => {
        resetSession(qc);
        router.push("/login");
      });
  }, [qc, router]);

  const refreshUser = useCallback(() => qc.invalidateQueries({ queryKey: ME_KEY }), [qc]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(applyLang(l));
      if (user) api("/auth/me", { method: "PATCH", body: { language: l } }).catch(() => {});
    },
    [user],
  );

  const signIn = useCallback(
    (u: User) => {
      qc.setQueryData(ME_KEY, { user: u });
      if (u.language) setLangState(applyLang(u.language));
    },
    [qc],
  );

  const value = useMemo<Ctx>(
    () => ({
      user,
      ready,
      lang,
      setLang,
      meta: meta.data ?? null,
      cities: locations.data?.cities ?? [],
      signIn,
      signOut,
      refreshUser,
      t: (k) => dictionaries[lang][k] ?? dictionaries.en[k] ?? k,
      L: (o) => (o ? (lang === "hi" ? o.hi : o.en) : ""),
      statusLabel: (s, fb) => (lang === "hi" ? (STATUS_HI[s] ?? fb ?? s) : (fb ?? s)),
    }),
    [user, ready, lang, setLang, meta.data, locations.data, signIn, signOut, refreshUser],
  );

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be used inside AppProvider");
  return c;
}
