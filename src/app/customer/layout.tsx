"use client";

import { RoleGuard } from "@/components/AppShell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RoleGuard role="customer">{children}</RoleGuard>;
}
