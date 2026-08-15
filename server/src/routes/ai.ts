import { Router } from "express";
import { buildPage, paginationQuerySchema, type PaginationQuery } from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateQuery, validated } from "../middleware/validate.js";
import { uploadImage } from "../middleware/upload.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { AiUnavailableError, InvalidImageTypeError } from "../errors/AppError.js";
import { pageOffset } from "@healthify/shared";
import * as chatRepo from "../repositories/chatRepository.js";
import { extractNutritionFromImage } from "../services/extractionService.js";

/**
 * AI endpoints.
 *
 * Extraction runs on Gemini, or on the offline mock provider that is the
 * default — so the feature works with no API key and nothing installed.
 *
 * Chat is still being rebuilt (Phase 6) and returns a truthful 503 with a
 * message the UI can show, rather than failing in a way that looks like a bug.
 * Chat history already lives in Postgres and is served normally.
 */
export const aiRouter: Router = Router();

aiRouter.use(authenticate);

/**
 * Reads nutrition from a photo of a meal or a nutrition label.
 *
 * Returns a **draft**, never an entry. The response has no entry id because
 * nothing was written: the values pre-fill an editable form and the user saves
 * them explicitly. `extractionService` has no food-entry repository in scope,
 * so this is enforced by what the module can reach rather than by convention.
 */
aiRouter.post(
  "/extract-nutrition",
  uploadImage,
  asyncHandler(async (req, res) => {
    if (req.file === undefined) {
      throw new InvalidImageTypeError(
        'No image was uploaded. Attach one file in a field named "image".',
      );
    }

    res.json(
      await extractNutritionFromImage(requireUserId(req), {
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
      }),
    );
  }),
);

aiRouter.post(
  "/chat",
  asyncHandler(async () => {
    throw new AiUnavailableError(
      "The chat assistant is being rebuilt on Gemini and is temporarily unavailable. " +
        "Meal logging, image extraction, goals and reports are unaffected.",
    );
  }),
);

// Paginated, per requirement D3 — the previous version returned an unbounded array.
aiRouter.get(
  "/chat/history",
  validateQuery(paginationQuerySchema),
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = validated<PaginationQuery>(req, "query");

    const [rows, total] = await Promise.all([
      chatRepo.listMessages(userId, query.pageSize, pageOffset(query)),
      chatRepo.countMessages(userId),
    ]);

    res.json(
      buildPage(
        rows.map((row) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          metadata: row.metadata,
          createdAt: row.createdAt.toISOString(),
        })),
        total,
        query,
      ),
    );
  }),
);
