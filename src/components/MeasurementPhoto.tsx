"use client";

import { useEffect, useRef, useState } from "react";
import {
  ScanError,
  scanNote,
  type MeasurementScan,
} from "@/lib/measurementNote";
import { useApp } from "./providers";
import { Alert, Button, Card } from "./ui";

/** Photo of handwritten sizes → fills the order form. The photo stays on screen so the tailor can compare. */
export function MeasurementPhoto({
  scan,
  garment,
  onScan,
  missing,
}: {
  scan: MeasurementScan | null;
  /** The garment already chosen on the form, if any */
  garment: string | null;
  onScan: (r: MeasurementScan) => void;
  /** Fields the chosen garment needs that the photo didn't have; null until a garment is chosen */
  missing: { key: string; en: string; hi: string }[] | null;
}) {
  const { t, L, meta } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function pick(file: File | undefined) {
    if (!file || !meta) return;
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    setError(null);
    try {
      onScan(await scanNote(file, meta, garment));
    } catch (e) {
      const problem = e instanceof ScanError ? e.problem : "engine";
      setError(
        t(
          problem === "photo"
            ? "scanBadPhoto"
            : problem === "empty"
              ? "scanEmpty"
              : "scanFailed",
        ),
      );
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  const done = scan && !busy && !error;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-semibold">{t("scanTitle")}</h2>
          <p className="text-sm text-muted">{t("scanDesc")}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          loading={busy}
          onClick={() => ref.current?.click()}
        >
          {busy ? t("scanReading") : preview ? t("scanAgain") : t("scanButton")}
        </Button>
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        aria-label={t("scanButton")}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt=""
          className="max-h-96 w-full rounded-xl border border-line bg-paper-2/50 object-contain"
        />
      )}
      <div aria-live="polite" className="space-y-2">
        {error && <Alert tone="error">{error}</Alert>}
        {done && (
          <Alert tone="warn">
            {t("scanDone")} {scan.convertedFromInches && t("scanInches")}{" "}
            {!missing && t("scanChooseGarment")}
          </Alert>
        )}
        {done && !!missing?.length && (
          <Alert>
            <b>{t("scanMissing")}:</b> {missing.map((f) => L(f)).join(", ")}
          </Alert>
        )}
        {done && !!scan.unmatched.length && (
          <Alert>
            <b>{t("scanUnmatched")}:</b> {scan.unmatched.join(", ")}
          </Alert>
        )}
      </div>
    </Card>
  );
}
