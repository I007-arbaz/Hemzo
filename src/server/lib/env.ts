function req(name: string, fallback?: string) {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing env var ${name}`);
  return v;
}

const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export const env = {
  /** Read on first use, not at import: `next build` imports server modules, and the build may not have runtime secrets. */
  get jwtSecret() {
    return req("JWT_SECRET", process.env.NODE_ENV === "production" ? undefined : "dev-secret");
  },
  /** Public origin of the app (mock payment redirect, trusted origin, secure cookies). */
  webUrl: appUrl,
  otpDevCode: process.env.NODE_ENV === "production" ? undefined : process.env.OTP_DEV_CODE,
  /** Show the OTP on the login screen. On until a real SMS provider is wired up; set SHOW_OTP=false then. */
  showOtp: (process.env.SHOW_OTP ?? "true") === "true",
  paymentProvider: process.env.PAYMENT_PROVIDER ?? "mock",
  platformFeePercent: Number(process.env.PLATFORM_FEE_PERCENT ?? 10),
  runJobs: (process.env.RUN_JOBS ?? "true") === "true",
};
