import { Router } from "express";
import { z } from "@healthify/shared";
import {
  activeGoalQuerySchema,
  goalCreateSchema,
  goalQuerySchema,
  goalUpdateSchema,
  type ActiveGoalQuery,
  type GoalCreate,
  type GoalQuery,
  type GoalUpdate,
} from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateBody, validateParams, validateQuery, validated } from "../middleware/validate.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { resolveTimeZone, todayIn } from "../lib/requestTime.js";
import * as service from "../services/goalService.js";

export const goalsRouter: Router = Router();

const idParamSchema = z.object({ id: z.string().uuid("Not a valid goal id") });
type IdParam = z.infer<typeof idParamSchema>;

goalsRouter.use(authenticate);

// Requirement D3: every list endpoint is paginated, goals included.
goalsRouter.get(
  "/",
  validateQuery(goalQuerySchema),
  asyncHandler(async (req, res) => {
    res.json(await service.listGoals(requireUserId(req), validated<GoalQuery>(req, "query")));
  }),
);

/**
 * Declared before `/:id` — Express matches in order, so the reverse would treat
 * "active" as a goal id and return a validation error for every request.
 */
goalsRouter.get(
  "/active",
  validateQuery(activeGoalQuerySchema),
  asyncHandler(async (req, res) => {
    const query = validated<ActiveGoalQuery>(req, "query");
    const date = query.date ?? todayIn(resolveTimeZone(req));
    res.json(await service.getActiveGoal(requireUserId(req), date));
  }),
);

goalsRouter.post(
  "/",
  validateBody(goalCreateSchema),
  asyncHandler(async (req, res) => {
    const goal = await service.createGoal(requireUserId(req), validated<GoalCreate>(req, "body"));
    res.status(201).json(goal);
  }),
);

goalsRouter.patch(
  "/:id",
  validateParams(idParamSchema),
  validateBody(goalUpdateSchema),
  asyncHandler(async (req, res) => {
    const goal = await service.updateGoal(
      requireUserId(req),
      validated<IdParam>(req, "params").id,
      validated<GoalUpdate>(req, "body"),
    );
    res.json(goal);
  }),
);

goalsRouter.delete(
  "/:id",
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    await service.deleteGoal(requireUserId(req), validated<IdParam>(req, "params").id);
    res.status(204).send();
  }),
);
