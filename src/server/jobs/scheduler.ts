import { autoConfirmDelivered, expireStaleRequests } from "../modules/orderService";

const g = globalThis as unknown as { __hemzoJobs?: ReturnType<typeof setInterval> };

/** In-process scheduler, started from instrumentation.ts. For multiple instances or serverless, move to a cron (e.g. Vercel Cron → /api/admin/jobs/run, or pg_cron). */
export function startJobs() {
  if (g.__hemzoJobs) return g.__hemzoJobs;
  const run = async () => {
    try {
      const expired = await expireStaleRequests();
      const confirmed = await autoConfirmDelivered();
      if (expired || confirmed) console.log(`[jobs] expired=${expired} autoConfirmed=${confirmed}`);
    } catch (e) {
      console.error("[jobs]", e);
    }
  };
  void run();
  g.__hemzoJobs = setInterval(run, 5 * 60_000);
  return g.__hemzoJobs;
}
