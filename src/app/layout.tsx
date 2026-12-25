import type { Metadata } from "next";
import { Suspense } from "react";
import "@fontsource/hind/400.css";
import "@fontsource/hind/500.css";
import "@fontsource/hind/600.css";
import "@fontsource/hind/700.css";
import "@fontsource/fraunces/500.css";
import "@fontsource/fraunces/600.css";
import "@fontsource/fraunces/700.css";
import { AppProvider } from "@/components/providers";
import { AppShell } from "@/components/AppShell";
import { Splash } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hemzo — clothes made to your measurements",
  description: "Hemzo takes your measurements and makes your clothes. Follow your order until it's ready.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col">
        <Suspense fallback={<Splash />}>
          <AppProvider>
            <AppShell>{children}</AppShell>
          </AppProvider>
        </Suspense>
      </body>
    </html>
  );
}
