function req(name: string, fallback?: string) {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing env var ${name}`);
  return v;
}

const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export const env = {
  jwtSecret: req("JWT_SECRET", process.env.NODE_ENV === "production" ? undefined : "dev-secret"),
  /** Public origin of the app (mock payment redirect, absolute upload URLs). */
  webUrl: appUrl,
  /** Public base of the API routes. */
  apiUrl: `${appUrl}/api`,
  otpDevCode: process.env.NODE_ENV === "production" ? undefined : process.env.OTP_DEV_CODE,
  paymentProvider: process.env.PAYMENT_PROVIDER ?? "mock",
  platformFeePercent: Number(process.env.PLATFORM_FEE_PERCENT ?? 10),
  runJobs: (process.env.RUN_JOBS ?? "true") === "true",
};
