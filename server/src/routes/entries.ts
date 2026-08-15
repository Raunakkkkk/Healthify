import { Router } from "express";
import { z } from "@healthify/shared";
import {
  foodEntryCreateSchema,
  foodEntryQuerySchema,
  foodEntryUpdateSchema,
  type FoodEntryCreate,
  type FoodEntryQuery,
  type FoodEntryUpdate,
} from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateBody, validateParams, validateQuery, validated } from "../middleware/validate.js";
import * as service from "../services/foodEntryService.js";
import { asyncHandler } from "../lib/asyncHandler.js";

/**
 * Routes are wiring only: authenticate, validate, call the service, respond.
 * No business rule and no database call appears in this file.
 */
export const entriesRouter: Router = Router();

const idParamSchema = z.object({ id: z.string().uuid("Not a valid entry id") });
type IdParam = z.infer<typeof idParamSchema>;

entriesRouter.use(authenticate);

entriesRouter.get(
  "/",
  validateQuery(foodEntryQuerySchema),
  asyncHandler(async (req, res) => {
    const page = await service.listEntries(
      requireUserId(req),
      validated<FoodEntryQuery>(req, "query"),
    );
    res.json(page);
  }),
);

entriesRouter.get(
  "/:id",
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    const entry = await service.getEntry(requireUserId(req), validated<IdParam>(req, "params").id);
    res.json(entry);
  }),
);

entriesRouter.post(
  "/",
  validateBody(foodEntryCreateSchema),
  asyncHandler(async (req, res) => {
    // No provenance argument: an entry created through the REST API is MANUAL
    // by definition, and the client has no way to claim otherwise.
    const entry = await service.createEntry(
      requireUserId(req),
      validated<FoodEntryCreate>(req, "body"),
    );
    res.status(201).json(entry);
  }),
);

entriesRouter.patch(
  "/:id",
  validateParams(idParamSchema),
  validateBody(foodEntryUpdateSchema),
  asyncHandler(async (req, res) => {
    const entry = await service.updateEntry(
      requireUserId(req),
      validated<IdParam>(req, "params").id,
      validated<FoodEntryUpdate>(req, "body"),
    );
    res.json(entry);
  }),
);

entriesRouter.delete(
  "/:id",
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    await service.deleteEntry(requireUserId(req), validated<IdParam>(req, "params").id);
    res.status(204).send();
  }),
);
