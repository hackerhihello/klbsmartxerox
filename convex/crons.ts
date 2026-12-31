import { cronJobs } from "convex/server";
import { api } from "./ref";
const jobs = cronJobs();
jobs.interval(
  "Retention and stalled jobs",
  { minutes: 1 },
  api.core.cleanup,
  {},
);
export default jobs;
