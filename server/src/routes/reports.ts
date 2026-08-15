import { Router } from "express";
import {
  dateRangeQuerySchema,
  macroQuerySchema,
  summaryQuerySchema,
  type DateRangeQuery,
  type MacroQuery,
  type SummaryQuery,
} from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateQuery, validated } from "../middleware/validate.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { resolveTimeZone, todayIn } from "../lib/requestTime.js";
import * as service from "../services/reportService.js";

export const reportsRouter: Router = Router();

reportsRouter.use(authenticate);

/** The whole dashboard in one request, so the first paint needs one round trip. */
reportsRouter.get(
  "/summary",
  validateQuery(summaryQuerySchema),
  asyncHandler(async (req, res) => {
    const query = validated<SummaryQuery>(req, "query");
    const tz = query.tz ?? resolveTimeZone(req);
    res.json(await service.getDailySummary(requireUserId(req), query.date ?? todayIn(tz), tz));
  }),
);

reportsRouter.get(
  "/calories",
  validateQuery(dateRangeQuerySchema),
  asyncHandler(async (req, res) => {
    const query = validated<DateRangeQuery>(req, "query");
    const tz = query.tz ?? resolveTimeZone(req);
    res.json(await service.getCalorieTrend(requireUserId(req), query.from, query.to, tz));
  }),
);

reportsRouter.get(
  "/macros",
  validateQuery(macroQuerySchema),
  asyncHandler(async (req, res) => {
    const query = validated<MacroQuery>(req, "query");
    const tz = query.tz ?? resolveTimeZone(req);
    res.json(
      await service.getMacroBreakdown(requireUserId(req), query.from, query.to, tz, query.groupBy),
    );
  }),
);

reportsRouter.get(
  "/micros",
  validateQuery(dateRangeQuerySchema),
  asyncHandler(async (req, res) => {
    const query = validated<DateRangeQuery>(req, "query");
    const tz = query.tz ?? resolveTimeZone(req);
    res.json(await service.getMicronutrientSummary(requireUserId(req), query.from, query.to, tz));
  }),
);

reportsRouter.get(
  "/goals",
  validateQuery(dateRangeQuerySchema),
  asyncHandler(async (req, res) => {
    const query = validated<DateRangeQuery>(req, "query");
    const tz = query.tz ?? resolveTimeZone(req);
    res.json(await service.getGoalComparison(requireUserId(req), query.from, query.to, tz));
  }),
);
