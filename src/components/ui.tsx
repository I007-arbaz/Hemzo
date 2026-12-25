"use client";

import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

const cx = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ");
export { cx };

export function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <Logo className="text-3xl" />
      <div className="tape h-1.5 w-40 animate-pulse rounded-full" />
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        "font-display font-semibold tracking-tight text-ink",
        className,
      )}
    >
      hem<span className="text-marigold">z</span>o
    </span>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  loading?: boolean;
  size?: "sm" | "md" | "lg";
};
export function Button({
  variant = "primary",
  loading,
  size = "md",
  className,
  children,
  disabled,
  ...rest
}: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "px-3 py-1.5 text-sm",
        size === "md" && "px-4 py-2.5",
        size === "lg" && "px-6 py-3.5 text-lg",
        variant === "primary" && "bg-ink text-paper hover:bg-ink/90",
        variant === "secondary" &&
          "border border-line bg-white text-ink hover:border-ink/40",
        variant === "ghost" && "text-ink-soft hover:bg-paper-2",
        variant === "danger" && "bg-thread text-white hover:bg-thread/90",
        variant === "success" && "bg-leaf text-white hover:bg-leaf/90",
        className,
      )}
    >
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  ...rest
}: {
  className?: string;
  children: ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cx(
        "rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[0_1px_0_rgba(29,42,68,0.04)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("block", className)}>
      {label && (
        <span className="mb-1.5 block text-sm font-medium text-ink-soft">
          {label}
        </span>
      )}
      {children}
      {hint && !error && (
        <span className="mt-1 block text-xs text-muted">{hint}</span>
      )}
      {error && <span className="mt-1 block text-xs text-thread">{error}</span>}
    </label>
  );
}

const inputCls =
  "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-ink placeholder:text-muted/70 focus:border-ink/50 focus:outline-none";
export function Input({
  className,
  suffix,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { suffix?: string }) {
  if (!suffix) return <input {...rest} className={cx(inputCls, className)} />;
  return (
    <div className="relative">
      <input {...rest} className={cx(inputCls, "pr-12", className)} />
      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-muted">
        {suffix}
      </span>
    </div>
  );
}
export function Select({
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...rest}
      className={cx(
        inputCls,
        "appearance-none bg-[length:12px] bg-[right_14px_center] bg-no-repeat pr-9",
        className,
      )}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%237b8297' stroke-width='1.6'/%3E%3C/svg%3E\")",
      }}
    >
      {children}
    </select>
  );
}
export function Textarea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx(inputCls, "min-h-24", className)} />;
}

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "good" | "warn" | "bad" | "info" | "accent";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        tone === "neutral" && "bg-paper-2 text-ink-soft",
        tone === "good" && "bg-leaf/10 text-leaf",
        tone === "warn" && "bg-marigold/15 text-marigold-dark",
        tone === "bad" && "bg-thread/10 text-thread",
        tone === "info" && "bg-ink/8 text-ink",
        tone === "accent" && "bg-marigold text-white",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(
  s: string,
): "neutral" | "good" | "warn" | "bad" | "info" {
  if (["completed", "delivered"].includes(s)) return "good";
  if (["requested", "accepted", "ready"].includes(s)) return "warn";
  if (["declined", "expired", "cancelled", "refunded", "disputed"].includes(s))
    return "bad";
  return "info";
}

export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "error" | "warn" | "success";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "rounded-xl border px-4 py-3 text-sm",
        tone === "info" && "border-ink/10 bg-ink/[0.03] text-ink-soft",
        tone === "error" && "border-thread/20 bg-thread/5 text-thread",
        tone === "warn" &&
          "border-marigold/30 bg-marigold/10 text-marigold-dark",
        tone === "success" && "border-leaf/20 bg-leaf/5 text-leaf",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  sub,
  action,
}: {
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {title}
        </h1>
        {sub && <p className="mt-1 text-ink-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-muted">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-marigold border-t-transparent" />
      {label}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-line px-6 py-12 text-center text-muted">
      {children}
    </div>
  );
}

export function Stars({
  value,
  size = "sm",
}: {
  value: number;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-0.5 text-marigold",
        size === "md" ? "text-lg" : "text-sm",
      )}
      aria-label={`${value} of 5`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= Math.round(value) ? "" : "opacity-25"}>
          ★
        </span>
      ))}
    </span>
  );
}

export function StarInput({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-ink-soft">{label}</span>
      <span className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            type="button"
            key={i}
            onClick={() => onChange(i)}
            className={cx(
              "text-2xl leading-none transition",
              i <= value ? "text-marigold" : "text-line hover:text-marigold/50",
            )}
            aria-label={`${i}`}
          >
            ★
          </button>
        ))}
      </span>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-6 w-11 rounded-full transition",
          checked ? "bg-leaf" : "bg-line",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition",
            checked ? "left-[22px]" : "left-0.5",
          )}
        />
      </button>
      {label && <span className="text-sm">{label}</span>}
    </label>
  );
}

/** Large selectable tile used in the order wizard. */
export function Choice({
  selected,
  onClick,
  title,
  desc,
  disabled,
  badge,
}: {
  selected: boolean;
  onClick: () => void;
  title: ReactNode;
  desc?: ReactNode;
  disabled?: boolean;
  badge?: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "relative w-full rounded-xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
        selected
          ? "border-ink bg-ink/[0.03]"
          : "border-line bg-white hover:border-ink/30",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium">{title}</span>
        {badge}
      </div>
      {desc && <div className="mt-1 text-sm text-muted">{desc}</div>}
    </button>
  );
}
