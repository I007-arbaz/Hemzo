import crypto from "node:crypto";

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function orderCode() {
  const bytes = crypto.randomBytes(6);
  return "HZ-" + Array.from(bytes, (b) => ALPHA[b % ALPHA.length]).join("");
}
export function numericOtp(len = 6) {
  return Array.from(crypto.randomBytes(len), (b) => String(b % 10)).join("");
}
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
