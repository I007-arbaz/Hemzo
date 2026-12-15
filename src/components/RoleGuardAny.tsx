"use client";

import { useApp } from "./providers";
import { Splash } from "./ui";

/** Shows a splash until someone is signed in. The redirect to /login happens in AppShell (guardRedirect). */
export function RoleGuardAny({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  if (!user) return <Splash />;
  return <>{children}</>;
}
