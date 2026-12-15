"use client";

import { useRef, useState } from "react";
import { uploadImage } from "@/lib/api";
import { useApp } from "./providers";
import { cx } from "./ui";

/** Upload one or more images; calls onChange with the full list of URLs. */
export function ImageUpload({
  value,
  onChange,
  max = 1,
  className,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
  className?: string;
}) {
  const { t } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setErr(null);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files).slice(0, max - value.length))
        urls.push(await uploadImage(f));
      onChange(max === 1 ? urls.slice(0, 1) : [...value, ...urls]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap gap-2">
        {value.map((u) => (
          <div
            key={u}
            className="group relative h-20 w-20 overflow-hidden rounded-lg border border-line"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt="" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== u))}
              className="absolute right-1 top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-ink/80 text-xs text-white group-hover:flex"
              aria-label={t("delete")}
            >
              ×
            </button>
          </div>
        ))}
        {value.length < max && (
          <button
            type="button"
            onClick={() => ref.current?.click()}
            disabled={busy}
            className={cx(
              "flex h-20 w-20 flex-col items-center justify-center rounded-lg border-2 border-dashed border-line text-xs text-muted hover:border-ink/30",
              busy && "animate-pulse",
            )}
          >
            <span className="text-xl">+</span>
            {busy ? t("uploading") : t("upload")}
          </button>
        )}
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        hidden
        onChange={(e) => pick(e.target.files)}
      />
      {err && <p className="mt-1 text-xs text-thread">{err}</p>}
    </div>
  );
}
