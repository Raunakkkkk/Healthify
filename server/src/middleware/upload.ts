import multer from "multer";
import type { NextFunction, Request, Response } from "express";
import { ALLOWED_IMAGE_TYPES, isAllowedImageType } from "@healthify/shared";
import { env } from "../config/env.js";
import { ImageTooLargeError, InvalidImageTypeError } from "../errors/AppError.js";

/**
 * A single in-memory image upload.
 *
 * Memory storage rather than disk: the buffer is validated, re-encoded, sent to
 * a provider and then dropped, so writing it to the filesystem would add a
 * temp-file lifecycle — and a cleanup bug — for no benefit. The size cap makes
 * the memory cost bounded and small.
 *
 * The `fileFilter` is a cheap first pass on the declared content type. It is
 * not the real check; a file's declared type is the client's claim about
 * itself. Proof comes from decoding it in `imageValidation.ts`.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.AI_MAX_IMAGE_MB * 1024 * 1024,
    files: 1,
    // Without this, a request could carry unbounded non-file fields alongside
    // the image and multer would buffer all of them.
    fields: 10,
  },
  fileFilter: (_req, file, callback) => {
    if (!isAllowedImageType(file.mimetype)) {
      callback(
        new InvalidImageTypeError(
          `Unsupported image type "${file.mimetype}". Allowed types: ${ALLOWED_IMAGE_TYPES.join(", ")}.`,
        ),
      );
      return;
    }
    callback(null, true);
  },
});

const singleImage = upload.single("image");

/**
 * Wraps multer so its failures leave as the application's error envelope.
 *
 * Multer rejects with a `MulterError` carrying its own `code` vocabulary
 * (`LIMIT_FILE_SIZE`, `LIMIT_UNEXPECTED_FILE`). Left alone those reach the
 * error middleware as unrecognised errors and become a generic 500 —
 * "the server broke" for what is really "your photo is too big". Translating
 * them here is what keeps the promise that every non-2xx response has the same
 * shape and a meaningful code.
 */
export function uploadImage(req: Request, res: Response, next: NextFunction): void {
  singleImage(req, res, (error: unknown) => {
    if (error === undefined || error === null) {
      next();
      return;
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(new ImageTooLargeError(env.AI_MAX_IMAGE_MB));
        return;
      }
      if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
        next(new InvalidImageTypeError('Upload exactly one image, in a field named "image".'));
        return;
      }
    }

    next(error);
  });
}
