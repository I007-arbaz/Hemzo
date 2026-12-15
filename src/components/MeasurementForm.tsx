"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { MeasurementProfile } from "@/lib/types";
import { BodyGuide } from "./BodyGuide";
import { useApp } from "./providers";
import { Alert, Button, Field, Input, cx } from "./ui";

/** Create/edit a measurement profile with the numbered visual guide. */
export function MeasurementForm({
  profile,
  onSaved,
  onCancel,
  onlyFor,
}: {
  profile?: MeasurementProfile | null;
  onSaved: (p: MeasurementProfile) => void;
  onCancel?: () => void;
  /** Garment code: show only the fields that garment needs */
  onlyFor?: string;
}) {
  const { t, L, meta, lang } = useApp();
  const [name, setName] = useState(profile?.name ?? "");
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(profile?.values ?? {}).map(([k, v]) => [k, String(v)]),
    ),
  );
  const [active, setActive] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const fields = useMemo(() => {
    const all = meta?.measurementFields ?? [];
    const needs = onlyFor
      ? meta?.garments.find((g) => g.code === onlyFor)?.needs
      : null;
    return needs ? all.filter((f) => needs.includes(f.key)) : all;
  }, [meta, onlyFor]);

  const fieldErr = (key: string) => {
    const f = fields.find((x) => x.key === key);
    const v = values[key];
    if (!f || !v) return null;
    const n = Number(v);
    if (Number.isNaN(n) || n < f.min || n > f.max)
      return `${f.min}–${f.max} ${t("cm")}`;
    return null;
  };

  async function save() {
    setError(null);
    const parsed = Object.fromEntries(
      Object.entries(values)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => [k, Number(v)]),
    );
    if (!name.trim()) return setError(`${t("profileName")}: ${t("required")}`);
    if (fields.some((f) => fieldErr(f.key))) return setError(t("warnings"));
    setSaving(true);
    try {
      const body = { name: name.trim(), values: parsed };
      const res = profile
        ? await api<{ profile: MeasurementProfile; warnings: string[] }>(
            `/measurements/${profile.id}`,
            { method: "PUT", body },
          )
        : await api<{ profile: MeasurementProfile; warnings: string[] }>(
            "/measurements",
            { body },
          );
      setWarnings(res.warnings);
      onSaved(res.profile);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  const activeField = fields.find((f) => f.no === active);

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <div className="md:sticky md:top-24 md:self-start">
        <div className="rounded-xl border border-line bg-paper-2/50 p-4">
          <BodyGuide
            active={active}
            highlight={fields.map((f) => f.no)}
            className="mx-auto max-w-55"
          />
          <div className="mt-3 min-h-14 text-sm">
            {activeField ? (
              <>
                <span className="font-semibold">
                  {activeField.no}. {L(activeField)}
                </span>
                <p className="text-ink-soft">
                  {lang === "hi" ? activeField.whereHi : activeField.whereEn}
                </p>
              </>
            ) : (
              <p className="text-ink-soft">{t("measureTip")}</p>
            )}
          </div>
        </div>
      </div>
      <div>
        <Field
          label={t("profileName")}
          hint={t("profileNameHint")}
          className="mb-5 max-w-xs"
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
          />
        </Field>
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {fields.map((f) => (
            <Field
              key={f.key}
              error={fieldErr(f.key)}
              label={
                <span className="flex items-center gap-2">
                  <span
                    className={cx(
                      "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white",
                      active === f.no ? "bg-marigold" : "bg-ink",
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
                onFocus={() => setActive(f.no)}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.key]: e.target.value }))
                }
              />
            </Field>
          ))}
        </div>
        {warnings.length > 0 && (
          <Alert tone="warn" className="mt-4">
            <b>{t("warnings")}:</b> {warnings.join(" · ")}
          </Alert>
        )}
        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}
        <div className="mt-6 flex gap-2">
          <Button onClick={save} loading={saving}>
            {t("save")}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              {t("cancel")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
