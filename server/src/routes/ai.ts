import { Router } from "express";
import {
  chatRequestSchema,
  paginationQuerySchema,
  type ChatRequest,
  type ChatStreamEvent,
  type PaginationQuery,
} from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateBody, validateQuery, validated } from "../middleware/validate.js";
import { uploadImage } from "../middleware/upload.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { InvalidImageTypeError } from "../errors/AppError.js";
import { resolveTimeZone } from "../lib/requestTime.js";
import { isValidTimeZone } from "../lib/timezone.js";
import { extractNutritionFromImage } from "../services/extractionService.js";
import { listHistory, runChatTurn } from "../services/chatService.js";

/**
 * AI endpoints.
 *
 * Both extraction and chat run on Gemini, or on the offline mock providers that
 * are the default — so every AI feature works with no API key and nothing
 * installed.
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

/**
 * One conversational turn, streamed as server-sent events.
 *
 * SSE rather than a plain JSON response because a turn can take several seconds
 * and involve tool calls the user benefits from seeing as they happen. It is
 * also the right shape for the job: one-way, server-to-client, over ordinary
 * HTTP — a WebSocket would add a second protocol and a connection lifecycle for
 * no gain.
 *
 * The stream always terminates with `done` or `error`, never silence, so the
 * client never has to guess whether a turn is still running.
 */
aiRouter.post(
  "/chat",
  validateBody(chatRequestSchema),
  asyncHandler(async (req, res) => {
    const body = validated<ChatRequest>(req, "body");
    const timeZone =
      body.tz !== undefined && isValidTimeZone(body.tz) ? body.tz : resolveTimeZone(req);

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Nginx buffers proxied responses by default, which would hold the whole
      // stream until the turn finished and defeat the point entirely.
      "X-Accel-Buffering": "no",
    });

    let clientGone = false;
    // On the *response*, not the request. `req` emits "close" as soon as its
    // stream ends — which for a parsed JSON body is immediately — so listening
    // there marks the client as gone before the first event is written and
    // silently suppresses the entire stream.
    res.on("close", () => {
      clientGone = true;
    });

    const emit = (event: ChatStreamEvent): boolean => {
      if (clientGone || res.writableEnded) return false;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      return true;
    };

    await runChatTurn({
      userId: requireUserId(req),
      message: body.message,
      timeZone,
      emit,
    });

    res.end();
  }),
);

// Paginated, per requirement D3 — the previous version returned an unbounded array.
aiRouter.get(
  "/chat/history",
  validateQuery(paginationQuerySchema),
  asyncHandler(async (req, res) => {
    res.json(await listHistory(requireUserId(req), validated<PaginationQuery>(req, "query")));
  }),
);
