"use client";

import Link from "next/link";
import { BodyGuide } from "@/components/BodyGuide";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui";

export default function Home() {
  const { t } = useApp();

  return (
    <div className="grid items-center gap-10 py-6 md:grid-cols-[1.2fr_1fr] md:py-14">
      <div>
        <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight md:text-6xl">
          {t("tagline")}
        </h1>
        <p className="mt-5 max-w-xl text-lg text-ink-soft">{t("heroSub")}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/login?role=customer">
            <Button size="lg">{t("getStarted")}</Button>
          </Link>
          <Link href="/login?role=tailor">
            <Button size="lg" variant="secondary">
              {t("imTailor")}
            </Button>
          </Link>
        </div>
        <ol className="mt-12 grid gap-5 sm:grid-cols-3">
          {(
            [
              ["how1", "how1d"],
              ["how2", "how2d"],
              ["how3", "how3d"],
            ] as const
          ).map(([h, d], i) => (
            <li key={h} className="border-t-2 border-ink pt-3">
              <span className="font-display text-2xl text-marigold">
                {i + 1}
              </span>

              <p className="font-semibold">{t(h)}</p>
              <p className="text-sm text-ink-soft">{t(d)}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="relative mx-auto w-full max-w-sm rounded-3xl border border-line bg-white p-8 shadow-sm">
        <div className="tape absolute -top-3 left-8 right-8 h-6 -rotate-2 rounded-sm opacity-90" />
        <BodyGuide active={4} />
      </div>
    </div>
  );
}
