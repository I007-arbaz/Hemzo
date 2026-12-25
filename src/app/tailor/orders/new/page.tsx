"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { MeasurementScan } from "@/lib/measurementNote";
import { useApi } from "@/lib/query";
import { rupees } from "@/lib/format";
import type { Order, PriceBreakdown as PB } from "@/lib/types";
import { BodyGuide } from "@/components/BodyGuide";
import { ImageUpload } from "@/components/ImageUpload";
import { MeasurementPhoto } from "@/components/MeasurementPhoto";
import { PriceBreakdown } from "@/components/PriceBreakdown";
import { useApp } from "@/components/providers";
import {
  Alert,
  Badge,
  Button,
  Card,
  Choice,
  Field,
  Input,
  PageHeader,
  Spinner,
  Textarea,
  Toggle,
  cx,
} from "@/components/ui";

type Pricing = {
  prices: { garment: string; basePricePaise: number; active: boolean }[];
  addons: { code: string; pricePaise: number }[];
  fabrics: {
    id: number;
    name: string;
    photoUrl: string | null;
    pricePerMeterPaise: number;
    inStock: boolean;
    metersPerGarment: Record<string, number>;
  }[];
};

const PHONE_RE = /^[6-9]\d{9}$/;

/** The tailor adds an order for a customer at the shop: who, what, measurements, fabric. Paid offline. */
export default function NewTailorOrder() {
  const { t, L, meta } = useApp();
  const router = useRouter();
  const qc = useQueryClient();
  const pricing = useApi<Pricing>("/tailor/pricing");

  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [garmentCode, setGarment] = useState<string | null>(null);
  const [addons, setAddons] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [scan, setScan] = useState<MeasurementScan | null>(null);
  const [unsure, setUnsure] = useState<string[]>([]);
  const [activeNo, setActiveNo] = useState<number | null>(null);
  const [fabricSource, setFabricSource] = useState<"customer" | "tailor">(
    "customer",
  );
  const [fabricId, setFabricId] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState("");
  const [paid, setPaid] = useState(false);
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Returning customer: fill in their name and last measurements (only into empty fields).
  const cleanPhone = phone
    .replace(/[\s-]/g, "")
    .replace(/^\+?91(?=\d{10}$)/, "");
  const lookup = useApi<{
    customer: {
      name: string | null;
      measurements: Record<string, number> | null;
    } | null;
  }>(PHONE_RE.test(cleanPhone) ? `/tailor/customers/${cleanPhone}` : null);
  const known = lookup.data?.customer;
  useEffect(() => {
    if (!known) return;
    if (known.name) setName((n) => n || known.name!);
    if (known.measurements) {
      setValues((v) => ({
        ...Object.fromEntries(
          Object.entries(known.measurements!).map(([k, x]) => [k, String(x)]),
        ),
        ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== "")),
      }));
    }
  }, [known]);

  const offered =
    pricing.data?.prices.filter((p) => p.active).map((p) => p.garment) ?? [];

  /** Fill the form from a photo. A new photo replaces whatever the previous one filled in. */
  function applyScan(r: MeasurementScan) {
    // A number typed by hand is more reliable than one read from a photo
    const typedPhone = cleanPhone !== scan?.phone ? cleanPhone : "";
    const nextPhone = typedPhone || (r.phone ?? "");
    // A different customer: don't keep any of the previous one's details
    const newCustomer = cleanPhone !== "" && nextPhone !== cleanPhone;
    if (nextPhone !== cleanPhone) setPhone(nextPhone);
    const typedName = !newCustomer && name !== scan?.name ? name : "";
    setName(typedName || (r.name ?? ""));
    setValues((v) => ({
      ...(newCustomer
        ? {}
        : Object.fromEntries(
            Object.entries(v).filter(([k]) => !(k in (scan?.values ?? {}))),
          )),
      ...Object.fromEntries(
        Object.entries(r.values).map(([k, x]) => [k, String(x)]),
      ),
    }));
    if (r.garment && !garmentCode && offered.includes(r.garment))
      setGarment(r.garment);
    setUnsure(
      r.uncertain.filter(
        (k) => !(k === "phone" && typedPhone) && !(k === "name" && typedName),
      ),
    );
    setScan(r);
  }

  const garment = meta?.garments.find((g) => g.code === garmentCode);
  const fields = useMemo(
    () =>
      (meta?.measurementFields ?? []).filter((f) =>
        garment?.needs.includes(f.key),
      ),
    [meta, garment],
  );
  const fabrics =
    pricing.data?.fabrics.filter(
      (f) => garmentCode && f.metersPerGarment[garmentCode],
    ) ?? [];
  const fieldErr = (key: string) => {
    const f = fields.find((x) => x.key === key);
    const v = values[key];
    if (!f || !v) return null;
    const n = Number(v);
    return Number.isNaN(n) || n < f.min || n > f.max
      ? `${f.min}–${f.max} ${t("cm")}`
      : null;
  };
  const measurements = useMemo(
    () =>
      Object.fromEntries(
        fields
          .filter((f) => values[f.key] && !Number.isNaN(Number(values[f.key])))
          .map((f) => [f.key, Number(values[f.key])]),
      ),
    [fields, values],
  );
  const measurementsDone =
    !!garment && fields.every((f) => values[f.key] && !fieldErr(f.key));

  const quoteBody = useMemo(
    () =>
      garmentCode &&
      measurementsDone &&
      (fabricSource === "customer" || fabricId)
        ? {
            garment: garmentCode,
            measurements,
            addons,
            fabricSource,
            fabricId: fabricSource === "tailor" ? fabricId : undefined,
          }
        : null,
    [
      garmentCode,
      measurementsDone,
      measurements,
      addons,
      fabricSource,
      fabricId,
    ],
  );
  const quote = useApi<{ price: PB; warnings: string[] }>(
    quoteBody ? "/tailor/quote" : null,
    { body: quoteBody ?? undefined },
  );

  const canSubmit =
    PHONE_RE.test(cleanPhone) &&
    name.trim().length > 0 &&
    !!quote.data &&
    !quote.error;

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const r = await api<{ order: Order }>("/orders", {
        body: {
          customer: { name: name.trim(), phone: cleanPhone },
          ...quoteBody,
          notes: notes || undefined,
          photos,
          dueDate: dueDate || undefined,
          paymentReceived: paid,
        },
      });
      await qc.invalidateQueries({ queryKey: ["/orders"] });
      router.push(`/tailor/orders/${r.order.id}`);
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  }

  if (pricing.isPending) return <Spinner />;
  const activeField = fields.find((f) => f.no === activeNo);
  const checkHint = (key: string) =>
    unsure.includes(key) ? (
      <span className="font-medium text-marigold-dark">{t("scanCheck")}</span>
    ) : undefined;

  return (
    <>
      <Link href="/tailor" className="text-sm text-muted hover:text-ink">
        ← {t("back")}
      </Link>
      <PageHeader title={t("newOrder")} />
      {!offered.length && (
        <Alert tone="warn" className="mb-6">
          {t("setPricesFirst")}{" "}
          <Link className="underline" href="/tailor/pricing">
            {t("priceList")} →
          </Link>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <MeasurementPhoto
            scan={scan}
            garment={garmentCode}
            onScan={applyScan}
            missing={
              garment
                ? fields.filter((f) => !(f.key in (scan?.values ?? {})))
                : null
            }
          />
          <Card className="space-y-4">
            <h2 className="font-semibold">{t("customerDetails")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("customerPhone")} hint={checkHint("phone")}>
                <Input
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setUnsure((u) => u.filter((k) => k !== "phone"));
                  }}
                  placeholder="98765 43210"
                  maxLength={14}
                />
              </Field>
              <Field label={t("customerFullName")} hint={checkHint("name")}>
                <Input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setUnsure((u) => u.filter((k) => k !== "name"));
                  }}
                  maxLength={80}
                />
              </Field>
            </div>
            {known && (
              <p className="text-xs text-muted">✓ {t("returningCustomer")}</p>
            )}
          </Card>

          <Card className="space-y-5">
            <div>
              <h2 className="mb-2 font-semibold">{t("chooseGarment")}</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {meta?.garments
                  .filter((g) => offered.includes(g.code))
                  .map((g) => {
                    const price = pricing.data?.prices.find(
                      (p) => p.garment === g.code,
                    );
                    return (
                      <Choice
                        key={g.code}
                        selected={garmentCode === g.code}
                        onClick={() => {
                          setGarment(g.code);
                          setFabricId(null);
                        }}
                        title={L(g)}
                        desc={price ? rupees(price.basePricePaise) : undefined}
                      />
                    );
                  })}
              </div>
            </div>
            {!!pricing.data?.addons.length && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">
                  {t("addons")}{" "}
                  <span className="font-normal text-muted">
                    ({t("optional")})
                  </span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  {pricing.data.addons.map((a) => (
                    <button
                      key={a.code}
                      type="button"
                      onClick={() =>
                        setAddons((x) =>
                          x.includes(a.code)
                            ? x.filter((c) => c !== a.code)
                            : [...x, a.code],
                        )
                      }
                      className={cx(
                        "rounded-full border px-4 py-1.5 text-sm",
                        addons.includes(a.code)
                          ? "border-ink bg-ink text-paper"
                          : "border-line bg-white",
                      )}
                    >
                      {L(meta?.addons.find((m) => m.code === a.code)) || a.code}{" "}
                      · {rupees(a.pricePaise)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {garment && (
            <Card>
              <h2 className="mb-4 font-semibold">{t("takeMeasurements")}</h2>
              <div className="grid gap-6 md:grid-cols-[200px_1fr]">
                <div className="rounded-xl border border-line bg-paper-2/50 p-3">
                  <BodyGuide
                    active={activeNo}
                    highlight={fields.map((f) => f.no)}
                    className="mx-auto max-w-44"
                  />
                  {activeField && (
                    <p className="mt-2 text-xs text-ink-soft">
                      <b>
                        {activeField.no}. {L(activeField)}
                      </b>
                    </p>
                  )}
                </div>
                <div className="grid content-start gap-x-4 gap-y-3 sm:grid-cols-2">
                  {fields.map((f) => (
                    <Field
                      key={f.key}
                      error={fieldErr(f.key)}
                      hint={checkHint(f.key)}
                      label={
                        <span className="flex items-center gap-2">
                          <span
                            className={cx(
                              "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white",
                              activeNo === f.no ? "bg-marigold" : "bg-ink",
                            )}
                          >
                            {f.no}
                          </span>
                          {L(f)}
                        </span>
                      }
                    >
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        suffix={t("cm")}
                        value={values[f.key] ?? ""}
                        placeholder={`${f.min}–${f.max}`}
                        onFocus={() => setActiveNo(f.no)}
                        onChange={(e) => {
                          setValues((v) => ({ ...v, [f.key]: e.target.value }));
                          setUnsure((u) => u.filter((k) => k !== f.key));
                        }}
                      />
                    </Field>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {garment && (
            <Card className="space-y-4">
              <h2 className="font-semibold">{t("fabric")}</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <Choice
                  selected={fabricSource === "customer"}
                  onClick={() => setFabricSource("customer")}
                  title={t("fabricCustomer")}
                />
                <Choice
                  selected={fabricSource === "tailor"}
                  disabled={!fabrics.length}
                  onClick={() => setFabricSource("tailor")}
                  title={t("fabricTailor")}
                />
              </div>
              {fabricSource === "tailor" && (
                <div className="space-y-2">
                  {fabrics.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!f.inStock}
                      onClick={() => setFabricId(f.id)}
                      className={cx(
                        "flex w-full items-center gap-3 rounded-xl border-2 p-2 text-left disabled:opacity-40",
                        fabricId === f.id ? "border-ink" : "border-line",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {f.photoUrl && (
                        <img
                          src={f.photoUrl}
                          alt=""
                          className="h-10 w-10 rounded-lg object-cover"
                        />
                      )}
                      <span className="flex-1 text-sm">
                        <span className="font-medium">{f.name}</span>
                        <br />
                        <span className="text-muted">
                          {rupees(f.pricePerMeterPaise)}
                          {t("perMeter")} · {f.metersPerGarment[garment.code]} m
                        </span>
                      </span>
                      {!f.inStock && (
                        <Badge tone="bad">{t("outOfStock")}</Badge>
                      )}
                    </button>
                  ))}
                </div>
              )}
              <Field label={`${t("notesForTailor")} (${t("optional")})`}>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={1000}
                />
              </Field>
              <ImageUpload value={photos} onChange={setPhotos} max={5} />
            </Card>
          )}
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <Card className="space-y-4 border-ink/20">
            <h2 className="font-semibold">{t("priceBreakdown")}</h2>
            {quote.error && <Alert tone="error">{quote.error.message}</Alert>}
            {quote.data ? (
              <PriceBreakdown price={quote.data.price} showFee={false} />
            ) : (
              <p className="text-sm text-muted">
                {garment ? t("takeMeasurements") : t("chooseGarment")} →
              </p>
            )}
            {!!quote.data?.warnings.length && (
              <Alert tone="warn">{quote.data.warnings.join(" · ")}</Alert>
            )}
            <Field
              label={`${t("deliveryDate")} (${t("optional")})`}
              hint={t("deliveryDateHint")}
            >
              <Input
                type="date"
                value={dueDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </Field>
            <Toggle
              checked={paid}
              onChange={setPaid}
              label={t("paymentReceivedNow")}
            />
            <p className="text-xs text-muted">{t("paidOffline")}</p>
            {error && <Alert tone="error">{error}</Alert>}
            <Button
              className="w-full"
              size="lg"
              disabled={!canSubmit}
              loading={saving}
              onClick={submit}
            >
              {t("createOrder")}
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}
