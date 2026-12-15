export const rupees = (paise: number | null | undefined) =>
  paise == null
    ? "—"
    : `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const toPaise = (rupeesStr: string | number) =>
  Math.round(Number(rupeesStr || 0) * 100);
export const fromPaise = (p: number | null | undefined) =>
  p == null ? "" : String(p / 100);

export function dateTime(d: string | Date | null | undefined, lang = "en") {
  if (!d) return "—";
  return new Date(d).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
export function dateOnly(d: string | Date | null | undefined, lang = "en") {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
export function timeLeft(d: string | Date | null | undefined) {
  if (!d) return "";
  const ms = new Date(d).getTime() - Date.now();
  if (ms <= 0) return "0h";
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${m}m`;
}
