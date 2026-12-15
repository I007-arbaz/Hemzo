// Runs once per server start. Starts the background jobs that used to run inside the Express API.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if ((process.env.RUN_JOBS ?? "true") !== "true") return;
  const { startJobs } = await import("./server/jobs/scheduler");
  startJobs();
}
