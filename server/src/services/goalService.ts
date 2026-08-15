import {
  buildPage,
  pageOffset,
  type GoalCreate,
  type GoalDto,
  type GoalQuery,
  type GoalUpdate,
  type Page,
} from "@healthify/shared";
import { GoalNotFoundError, GoalNotSetError, GoalOverlapError } from "../errors/AppError.js";
import * as repo from "../repositories/goalRepository.js";
import type { UserId } from "../repositories/types.js";
import { toGoalDto } from "./mappers.js";

/** Postgres raises this when the goal-overlap EXCLUDE constraint is violated. */
const EXCLUSION_VIOLATION = "23P01";

/**
 * Overlap is enforced by the database, not by a read-then-write check here.
 *
 * Checking first would be a race: two concurrent requests could both find no
 * conflict and both insert. Letting the constraint decide makes the guarantee
 * absolute, and this translates the driver error into the API's vocabulary.
 */
function rethrowOverlap(error: unknown): never {
  const code = (error as { code?: unknown; cause?: { code?: unknown } })?.code;
  const causeCode = (error as { cause?: { code?: unknown } })?.cause?.code;

  if (code === EXCLUSION_VIOLATION || causeCode === EXCLUSION_VIOLATION) {
    throw new GoalOverlapError();
  }
  throw error;
}

export async function listGoals(userId: UserId, query: GoalQuery): Promise<Page<GoalDto>> {
  const [rows, total] = await Promise.all([
    repo.listGoals(userId, query.pageSize, pageOffset(query)),
    repo.countGoals(userId),
  ]);

  return buildPage(rows.map(toGoalDto), total, query);
}

/**
 * The goal in force on `date`.
 *
 * Raises `GOAL_NOT_SET` rather than returning null so the client can tell "no
 * goal for this date" apart from a failed request — the dashboard renders a
 * different, guiding empty state for the former.
 */
export async function getActiveGoal(userId: UserId, date: string): Promise<GoalDto> {
  const row = await repo.findActiveGoal(userId, date);
  if (row === undefined) throw new GoalNotSetError();
  return toGoalDto(row);
}

/** Null-returning variant, for callers that treat "no goal" as normal. */
export async function findActiveGoal(userId: UserId, date: string): Promise<GoalDto | null> {
  const row = await repo.findActiveGoal(userId, date);
  return row === undefined ? null : toGoalDto(row);
}

export async function createGoal(userId: UserId, input: GoalCreate): Promise<GoalDto> {
  try {
    const row = await repo.insertGoal(userId, {
      dailyCalories: input.dailyCalories,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      targetWeightKg: input.targetWeightKg ?? null,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    });
    return toGoalDto(row);
  } catch (error) {
    rethrowOverlap(error);
  }
}

export async function updateGoal(userId: UserId, id: string, input: GoalUpdate): Promise<GoalDto> {
  const values: Parameters<typeof repo.updateGoal>[2] = {};

  if (input.dailyCalories !== undefined) values.dailyCalories = input.dailyCalories;
  if (input.proteinG !== undefined) values.proteinG = input.proteinG;
  if (input.carbsG !== undefined) values.carbsG = input.carbsG;
  if (input.fatG !== undefined) values.fatG = input.fatG;
  if (input.targetWeightKg !== undefined) values.targetWeightKg = input.targetWeightKg;
  if (input.startDate !== undefined) values.startDate = input.startDate;
  if (input.endDate !== undefined) values.endDate = input.endDate;

  try {
    const row = await repo.updateGoal(userId, id, values);
    if (row === undefined) throw new GoalNotFoundError();
    return toGoalDto(row);
  } catch (error) {
    if (error instanceof GoalNotFoundError) throw error;
    rethrowOverlap(error);
  }
}

export async function deleteGoal(userId: UserId, id: string): Promise<void> {
  const deleted = await repo.deleteGoal(userId, id);
  if (!deleted) throw new GoalNotFoundError();
}
