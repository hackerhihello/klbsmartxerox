import { cronJobs } from "convex/server";
import { api } from "./ref";
const jobs = cronJobs();
jobs.interval(
  "Retention and stalled jobs",
  { minutes: 1 },
  api.core.cleanup,
  {},
);

// 18:30 UTC is midnight in India.
jobs.daily(
  "Remove orders older than seven days",
  { hourUTC: 18, minuteUTC: 30 },
  api.core.purgeOrders,
  {},
);
export default jobs;
