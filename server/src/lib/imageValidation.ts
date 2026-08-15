import sharp, { type Metadata } from "sharp";
import { isAllowedImageType, MAX_IMAGE_EDGE_PX, ALLOWED_IMAGE_TYPES } from "@healthify/shared";
import { InvalidImageTypeError, ImageTooLargeError } from "../errors/AppError.js";
import { logger } from "../config/logger.js";

/**
 * Everything that must be true of an upload before a model ever sees it.
 *
 * The order matters, and each step exists because the one before it is not
 * sufficient:
 *
 * 1. **The declared content type** is the client's claim about the file. It is
 *    free to lie, so this only cheaply rejects the honest mistakes.
 * 2. **The byte length** is checked here as well as by multer, because multer's
 *    limit aborts mid-stream with its own error shape; this produces the
 *    application's error envelope for the case where a buffer arrives by some
 *    other path.
 * 3. **A real decode** is the actual proof. A `.exe` renamed to `.jpg` passes
 *    both checks above and fails here, because nothing but an image decodes as
 *    an image. This is also why the decode is not skipped when the type looks
 *    fine — the type is not evidence.
 * 4. **Re-encoding** means the bytes sent onward are ones this process
 *    produced, not ones a stranger uploaded. Whatever was in the original
 *    container — trailing payloads, malformed EXIF, a polyglot file — does not
 *    survive being decoded to raster and encoded again.
 *
 * Stripping metadata is a privacy consequence worth stating: phone photos carry
 * GPS coordinates, and a nutrition tracker has no business forwarding the
 * user's home address to a third-party model. sharp drops EXIF unless asked to
 * keep it, and it is not asked.
 */

export interface ValidatedImage {
  /** Re-encoded bytes, bounded in dimension. Safe to send to a provider. */
  buffer: Buffer;
  /** The MIME type of `buffer`, which may differ from what was uploaded. */
  mediaType: string;
  width: number;
  height: number;
  /** True when the image was larger than the edge cap and was scaled down. */
  resized: boolean;
}

/** A decode that runs away is a denial of service; sharp is bounded explicitly. */
const DECODE_PIXEL_LIMIT = 100_000_000;

/**
 * Formats sharp may report. Deliberately narrower than what sharp can decode:
 * accepting a TIFF or an SVG here because the decoder happens to support it
 * would widen the attack surface past what the API promises.
 */
const DECODED_FORMAT_TO_MEDIA_TYPE: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function validateAndNormaliseImage(
  input: Buffer,
  declaredType: string,
  maxMb: number,
): Promise<ValidatedImage> {
  if (!isAllowedImageType(declaredType)) {
    throw new InvalidImageTypeError(
      `Unsupported image type "${declaredType}". Allowed types: ${ALLOWED_IMAGE_TYPES.join(", ")}.`,
    );
  }

  if (input.byteLength === 0) {
    throw new InvalidImageTypeError("The uploaded file is empty.");
  }

  if (input.byteLength > maxMb * 1024 * 1024) {
    throw new ImageTooLargeError(maxMb);
  }

  const pipeline = sharp(input, { limitInputPixels: DECODE_PIXEL_LIMIT, failOn: "error" });

  let metadata: Metadata;
  try {
    metadata = await pipeline.metadata();
  } catch (error) {
    // The decode failing is the point of this step, so it is a 415 rather than
    // a 500: the request was bad, the server is fine.
    logger.debug({ err: error, declaredType }, "Rejected an upload that is not a decodable image");
    throw new InvalidImageTypeError(
      "That file could not be read as an image. Upload a JPEG, PNG or WebP photo.",
    );
  }

  const format = metadata.format ?? "";
  const actualType = DECODED_FORMAT_TO_MEDIA_TYPE[format];

  if (actualType === undefined) {
    throw new InvalidImageTypeError(
      `That file decoded as "${format || "an unknown format"}", which is not supported. ` +
        "Upload a JPEG, PNG or WebP photo.",
    );
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;

  if (width === 0 || height === 0) {
    // "Reports no dimensions" describes what the decoder found, which is not
    // something the person holding a broken photo can act on.
    throw new InvalidImageTypeError(
      "That image appears to be damaged and could not be read. Try taking the photo again.",
    );
  }

  const longestEdge = Math.max(width, height);
  const resized = longestEdge > MAX_IMAGE_EDGE_PX;

  // Re-encoded as JPEG regardless of what arrived. One output format keeps the
  // provider call uniform, and quality 85 is well below the point where further
  // detail would change a nutrition reading.
  const output = sharp(input, { limitInputPixels: DECODE_PIXEL_LIMIT, failOn: "error" })
    .rotate() // Applies the EXIF orientation before the tag is discarded.
    .resize({
      width: MAX_IMAGE_EDGE_PX,
      height: MAX_IMAGE_EDGE_PX,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 85 });

  const { data, info } = await output.toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    mediaType: "image/jpeg",
    width: info.width,
    height: info.height,
    resized,
  };
}
