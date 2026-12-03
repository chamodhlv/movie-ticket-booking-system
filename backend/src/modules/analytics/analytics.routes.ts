import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import {
  cancellationsReport,
  occupancyReport,
  resolveRange,
  salesReport,
  topMoviesReport,
} from "./analytics.service";

// Mounted at /api/admin/analytics by admin.routes.ts, AFTER its "admins only" check.
export const analyticsRouter = Router();

// ?from=2026-11-01&to=2026-11-30&cinema=<id>   (all three optional: default is the last 30 days,
// all cinemas). Dates are whole days in the cinema's timezone and both ends are included.
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const querySchema = z.object({
  from: day.optional(),
  to: day.optional(),
  cinema: z
    .string()
    .refine((v) => Types.ObjectId.isValid(v), "Invalid cinema id")
    .optional(),
});

function parse(query: unknown) {
  const q = querySchema.parse(query);
  return {
    range: resolveRange(q.from, q.to),
    cinema: q.cinema ? new Types.ObjectId(q.cinema) : undefined,
  };
}

// Four small endpoints instead of one giant one: the page asks for them in parallel, so each chart
// appears as soon as ITS numbers are ready and one slow report can't blank the whole page.
analyticsRouter.get("/sales", async (req, res) => {
  const { range, cinema } = parse(req.query);
  res.json(await salesReport(range, cinema));
});

analyticsRouter.get("/top-movies", async (req, res) => {
  const { range, cinema } = parse(req.query);
  const { limit } = z
    .object({ limit: z.coerce.number().int().min(1).max(50).default(10) })
    .parse(req.query);
  res.json(await topMoviesReport(range, limit, cinema));
});

analyticsRouter.get("/occupancy", async (req, res) => {
  const { range, cinema } = parse(req.query);
  res.json(await occupancyReport(range, cinema));
});

analyticsRouter.get("/cancellations", async (req, res) => {
  const { range, cinema } = parse(req.query);
  res.json(await cancellationsReport(range, cinema));
});
