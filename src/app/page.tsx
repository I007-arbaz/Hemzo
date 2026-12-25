"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui";
import { GARMENT_IMAGES } from "@/lib/garmentImages";
import fabric from "../../public/images/fabric.jpg";
import model from "../../public/images/model-blazer.jpg";
import measure from "../../public/images/step-measure.jpg";
import stitch from "../../public/images/step-stitch.jpg";

const at = (i: number) => ({ "--i": i }) as CSSProperties;

const MAKES = [
  { code: "kurta", key: "makeKurta" },
  { code: "shirt", key: "makeShirt" },
  { code: "blazer", key: "makeBlazer" },
  { code: "pant", key: "makePant" },
] as const;

const TRACK = ["accepted", "fabric_received", "stitching", "ready"] as const;
const TRACK_EN = [
  "Order created",
  "Fabric received",
  "Stitching started",
  "Ready",
];

export default function Home() {
  const { t } = useApp();

  return (
    <div className="space-y-20 pb-6 md:space-y-28">
      <Hero />

      <section>
        <h2 className="reveal font-display text-3xl font-semibold tracking-tight md:text-4xl">
          {t("makeTitle")}
        </h2>
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
          {MAKES.map(({ code, key }) => (
            <figure
              key={code}
              className="reveal group relative overflow-hidden rounded-card bg-paper-2"
            >
              <Image
                src={GARMENT_IMAGES[code]!}
                alt=""
                placeholder="blur"
                sizes="(min-width: 768px) 270px, 50vw"
                className="aspect-5/6 w-full object-cover transition duration-700 group-hover:scale-105"
              />
              <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ink/85 to-transparent px-4 pb-3 pt-12 font-display text-lg font-semibold text-paper md:text-xl">
                {t(key)}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section>
        <h2 className="reveal font-display text-3xl font-semibold tracking-tight md:text-4xl">
          {t("howTitle")}
        </h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
          <Step n={1} title={t("how1")} text={t("how1d")}>
            <Image
              src={measure}
              alt=""
              placeholder="blur"
              sizes="(min-width: 768px) 360px, 100vw"
              className="h-full w-full object-cover"
            />
          </Step>
          <Step n={2} title={t("how2")} text={t("how2d")}>
            <Image
              src={stitch}
              alt=""
              placeholder="blur"
              sizes="(min-width: 768px) 360px, 100vw"
              className="h-full w-full object-cover"
            />
          </Step>
          <Step n={3} title={t("how3")} text={t("how3d")}>
            <Tracker />
          </Step>
        </ol>
      </section>

      <section className="reveal relative overflow-hidden rounded-3xl bg-ink">
        <Image
          src={fabric}
          alt=""
          placeholder="blur"
          sizes="(min-width: 1152px) 1120px, 100vw"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-linear-to-r from-ink via-ink/85 to-ink/30" />
        <div className="relative max-w-xl px-6 py-14 text-paper md:px-12 md:py-20">
          <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">
            {t("fabricTitle")}
          </h2>
          <p className="mt-3 text-lg text-paper/85">{t("fabricText")}</p>
          <Link href="/login?role=customer" className="mt-7 inline-block">
            <Button size="lg" variant="secondary">
              {t("getStarted")}
            </Button>
          </Link>
        </div>
      </section>

      <PhotoCredits />
    </div>
  );
}

function Hero() {
  const { t } = useApp();
  return (
    <section>
      <div className="grid items-center gap-12 md:grid-cols-[1.15fr_1fr] md:gap-10 md:py-6">
        <div>
          <h1 className="rise font-display text-[2.6rem] font-semibold leading-[1.12] tracking-tight md:text-6xl">
            {t("tagline")}
          </h1>
          <p className="rise mt-5 max-w-xl text-lg text-ink-soft" style={at(1)}>
            {t("heroSub")}
          </p>
          <div className="rise mt-8 flex flex-wrap gap-3" style={at(2)}>
            <Link href="/login?role=customer">
              <Button size="lg">{t("getStarted")}</Button>
            </Link>
            <Link href="/login?role=tailor">
              <Button size="lg" variant="secondary">
                {t("imTailor")}
              </Button>
            </Link>
          </div>
        </div>

        <div
          className="rise relative mx-auto w-full max-w-68 md:max-w-sm"
          style={at(2)}
        >
          <div className="tape absolute -top-3 left-10 right-10 z-10 h-6 -rotate-2 rounded-sm opacity-90" />
          <div className="relative aspect-4/5 overflow-hidden rounded-3xl shadow-lg">
            <Image
              src={model}
              alt=""
              preload
              placeholder="blur"
              sizes="(min-width: 768px) 384px, 272px"
              className="h-full w-full object-cover"
            />
            {/* Measuring lines drawn over the model: height, shoulder, waist */}
            <svg
              viewBox="0 0 400 500"
              className="absolute inset-0 h-full w-full"
              fill="none"
              stroke="#f2c94c"
              strokeWidth="3"
              strokeLinecap="round"
              aria-hidden
            >
              {HERO_LINES.map((d, i) => (
                <path
                  key={d}
                  d={d}
                  pathLength={1}
                  className="draw"
                  style={at(i)}
                />
              ))}
            </svg>
          </div>
          <Image
            src={GARMENT_IMAGES.kurta!}
            alt=""
            placeholder="blur"
            sizes="150px"
            className="float absolute -bottom-7 -left-9 w-28 rounded-2xl border-4 border-white shadow-lg md:-left-14 md:w-36"
          />
          <Image
            src={GARMENT_IMAGES.shirt!}
            alt=""
            placeholder="blur"
            sizes="130px"
            style={at(1)}
            className="float absolute -right-8 top-12 w-24 rounded-2xl border-4 border-white shadow-lg md:-right-6 md:w-28"
          />
        </div>
      </div>
      <TapeRoll />
    </section>
  );
}

/** Each line has a short tick at both ends, like the measuring guide on the order form. */
const HERO_LINES = [
  "M276 80 H292 M284 80 V490 M276 490 H292",
  "M148 160 V176 M148 168 H250 M250 160 V176",
  "M164 265 V281 M164 273 H242 M242 265 V281",
];

/** A measuring tape that slides past. Two identical halves, so the loop has no seam. */
function TapeRoll() {
  const half = Array.from({ length: 40 }, (_, i) => i + 1);
  return (
    <div
      className="mt-20 overflow-hidden rounded-md bg-[#f2c94c] shadow-sm"
      aria-hidden
    >
      <div className="tape-roll flex w-max">
        {[...half, ...half].map((n, i) => (
          <span
            key={i}
            className="flex h-9 w-14 shrink-0 items-end border-l-2 border-ink/70 bg-[repeating-linear-gradient(90deg,transparent_0_12px,rgba(29,42,68,.45)_12px_13px)] bg-[length:100%_9px] bg-top bg-no-repeat pb-0.5 pl-1.5 text-sm font-semibold tabular-nums text-ink"
          >
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  text,
  children,
}: {
  n: number;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <li className="reveal">
      <div className="aspect-3/2 overflow-hidden rounded-card border border-line bg-white">
        {children}
      </div>
      <p className="mt-4 flex items-baseline gap-2.5 text-lg font-semibold">
        <span className="font-display text-2xl text-marigold">{n}</span>
        {title}
      </p>
      <p className="mt-1 text-ink-soft">{text}</p>
    </li>
  );
}

/** What a customer sees while their clothes are being made. */
function Tracker() {
  const { statusLabel } = useApp();
  return (
    <ul className="flex h-full flex-col justify-center gap-4 px-8" aria-hidden>
      {TRACK.map((s, i) => (
        <li key={s} className="relative flex items-center gap-4">
          {i > 0 && (
            <span
              className="step-on absolute bottom-1/2 left-2.25 h-10 w-0.5 bg-leaf"
              style={at(i)}
            />
          )}
          <span
            className="step-on relative flex h-5 w-5 items-center justify-center rounded-full bg-leaf text-xs text-white"
            style={at(i)}
          >
            ✓
          </span>
          <span className="font-medium">{statusLabel(s, TRACK_EN[i]!)}</span>
        </li>
      ))}
    </ul>
  );
}

const CREDITS = [
  {
    by: "JK Werner",
    url: "https://commons.wikimedia.org/wiki/File:Sherwani_pattern_in_Hyderabad.jpg",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
  },
  {
    by: "Cristian Ilie",
    url: "https://commons.wikimedia.org/wiki/File:Filip_Cezar_-_Inside_the_workshop.jpg",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    by: "Anthony Easton",
    url: "https://commons.wikimedia.org/wiki/File:Fabric,_Queen_STreet_(89405655).jpg",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
  },
];

/** Required by these photos' licences. The other photos are CC0 and need no credit. */
function PhotoCredits() {
  const { t } = useApp();
  return (
    <p className="text-xs text-muted">
      {t("photoCredits")}:{" "}
      {CREDITS.map((c, i) => (
        <span key={c.url}>
          {i > 0 && ", "}
          <a className="underline" href={c.url}>
            {c.by}
          </a>{" "}
          (
          <a className="underline" href={c.licenseUrl}>
            {c.license}
          </a>
          )
        </span>
      ))}
      . {t("photosCropped")}
    </p>
  );
}
