import { Router } from "express";
import { buildPage, paginationQuerySchema, type PaginationQuery } from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateQuery, validated } from "../middleware/validate.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { AiUnavailableError } from "../errors/AppError.js";
import { pageOffset } from "@healthify/shared";
import * as chatRepo from "../repositories/chatRepository.js";

/**
 * AI endpoints during the migration window.
 *
 * Extraction and chat previously ran on locally-hosted Ollama models against
 * MongoDB. Both are being rebuilt on Gemini and Postgres in Phases 5 and 6.
 * Porting ~800 lines of Ollama-and-Mongoose code to Postgres now, only to
 * delete it two phases later, would be work thrown away — and keeping Mongoose
 * alive just to serve it would block removing the second database.
 *
 * So these two return a truthful 503 with a message the UI can show, rather
 * than failing in a way that looks like a bug. Chat history already lives in
 * Postgres and is served normally.
 */
export const aiRouter: Router = Router();

aiRouter.use(authenticate);

const MIGRATION_NOTICE =
  "AI features are being migrated from local models to Gemini and are temporarily unavailable. " +
  "Meal logging, goals and reports are unaffected.";

aiRouter.post(
  "/extract-nutrition",
  asyncHandler(async () => {
    throw new AiUnavailableError(MIGRATION_NOTICE);
  }),
);

aiRouter.post(
  "/chat",
  asyncHandler(async () => {
    throw new AiUnavailableError(MIGRATION_NOTICE);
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
