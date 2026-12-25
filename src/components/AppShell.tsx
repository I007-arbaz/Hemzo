"use client";

import Link from "next/link";
import {
  redirect,
  usePathname,
  useSearchParams,
  type ReadonlyURLSearchParams,
} from "next/navigation";
import { useState } from "react";
import { useApi } from "@/lib/query";
import type { DictKey } from "@/lib/i18n";
import type { Role, User } from "@/lib/types";
import { homeFor, useApp } from "./providers";
import { Logo, Splash, cx } from "./ui";

const NAV: Record<Role, { href: string; key: DictKey }[]> = {
  customer: [{ href: "/customer", key: "myOrders" }],
  tailor: [
    { href: "/tailor", key: "dashboard" },
    { href: "/tailor/orders/new", key: "newOrder" },
    { href: "/tailor/pricing", key: "priceList" },
    { href: "/tailor/profile", key: "shopProfile" },
    { href: "/tailor/payouts", key: "payouts" },
  ],
  admin: [{ href: "/admin", key: "admin" }],
};

const AREAS = ["/customer", "/tailor", "/admin"] as const;
const SIGNED_IN_ONLY = [...AREAS, "/notifications"];
const within = (path: string, base: string) =>
  path === base || path.startsWith(`${base}/`);

/**
 * Where the current URL should send this user, or null to stay. All auth routing lives here, in the
 * always-visible shell: pages left behind stay mounted (hidden) under Cache Components, so a redirect
 * rendered inside a page could fire after the user has already moved on.
 */
function guardRedirect(
  pathname: string,
  search: ReadonlyURLSearchParams,
  user: User | null,
): string | null {
  if (!user) {
    return SIGNED_IN_ONLY.some((p) => within(pathname, p))
      ? `/login?next=${encodeURIComponent(pathname)}`
      : null;
  }
  if (pathname === "/") return homeFor(user.role);
  if (pathname === "/login") {
    const next = search.get("next");
    return next?.startsWith("/") && !next.startsWith("//")
      ? next
      : homeFor(user.role);
  }
  const area = AREAS.find((a) => within(pathname, a));
  return area && area !== `/${user.role}` ? homeFor(user.role) : null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, ready, t, lang, setLang, signOut } = useApp();
  const pathname = usePathname();
  const search = useSearchParams();
  const target = ready ? guardRedirect(pathname, search, user) : null;
  if (target) redirect(target);
  // Same key as the notifications page, so "mark all read" there clears this badge too.
  const { data: unread = 0 } = useApi<{ read: boolean }[], number>(
    "/notifications",
    {
      enabled: !!user,
      refetchInterval: 30_000,
      select: (n) => n.filter((x) => !x.read).length,
    },
  );
  // The mobile menu is open only on the page where it was opened, so navigating closes it.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const menuOpen = menuOpenOn === pathname;
  const setMenuOpen = (open: boolean) => setMenuOpenOn(open ? pathname : null);

  if (!ready) return <Splash />;
  const nav = user ? NAV[user.role] : [];

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link href="/" className="text-2xl">
            <Logo />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {nav.map((n) => {
              const active =
                n.href === pathname ||
                (n.href !== `/${user?.role}` && pathname.startsWith(n.href));
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cx(
                    "rounded-lg px-3 py-2 text-sm font-medium transition",
                    active
                      ? "bg-ink text-paper"
                      : "text-ink-soft hover:bg-paper-2",
                  )}
                >
                  {t(n.key)}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setLang(lang === "en" ? "hi" : "en")}
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm font-medium"
              aria-label="Switch language"
            >
              {lang === "en" ? "हिंदी" : "English"}
            </button>
            {user ? (
              <>
                <Link
                  href="/notifications"
                  className="relative rounded-lg p-2 hover:bg-paper-2"
                  aria-label={t("notifications")}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                  </svg>
                  {unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-thread px-1 text-[10px] font-bold text-white">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                </Link>
                <button
                  onClick={signOut}
                  className="hidden rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-paper-2 md:block"
                >
                  {t("logout")}
                </button>
                <button
                  onClick={() => setMenuOpen(!menuOpen)}
                  className="rounded-lg p-2 hover:bg-paper-2 md:hidden"
                  aria-label="Menu"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M4 7h16M4 12h16M4 17h16" />
                  </svg>
                </button>
              </>
            ) : (
              pathname !== "/login" && (
                <Link
                  href="/login"
                  className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper"
                >
                  {t("login")}
                </Link>
              )
            )}
          </div>
        </div>
        {menuOpen && user && (
          <nav className="border-t border-line bg-paper px-4 py-2 md:hidden">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className="block rounded-lg px-3 py-2.5 font-medium"
              >
                {t(n.key)}
              </Link>
            ))}
            <button
              onClick={signOut}
              className="block w-full rounded-lg px-3 py-2.5 text-left text-thread"
            >
              {t("logout")}
            </button>
          </nav>
        )}
        <div className="tape h-1 opacity-80" />
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </>
  );
}

/** Shows a splash until the user has this role. The redirect itself happens in AppShell (guardRedirect). */
export function RoleGuard({
  role,
  children,
}: {
  role: Role;
  children: React.ReactNode;
}) {
  const { user } = useApp();
  if (!user || user.role !== role) return <Splash />;
  return <>{children}</>;
}
