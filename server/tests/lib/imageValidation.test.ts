import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_IMAGE_EDGE_PX } from "@healthify/shared";
import { validateAndNormaliseImage } from "../../src/lib/imageValidation.js";
import { AppError } from "../../src/errors/AppError.js";

/**
 * Images are generated here rather than committed as fixtures.
 *
 * A binary fixture is opaque: nobody reviewing this can tell what is in it, and
 * "the 2000px case" is a filename rather than a fact. Generating them makes the
 * input to every assertion readable, and makes adding a case a one-line change.
 */

function solid(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 120, g: 160, b: 90 } },
  });
}

const jpeg = (width: number, height: number) => solid(width, height).jpeg().toBuffer();
const png = (width: number, height: number) => solid(width, height).png().toBuffer();
const webp = (width: number, height: number) => solid(width, height).webp().toBuffer();

async function expectRejected(
  body: () => Promise<unknown>,
  code: "INVALID_IMAGE_TYPE" | "IMAGE_TOO_LARGE",
): Promise<AppError> {
  try {
    await body();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    return error as AppError;
  }
  throw new Error(`Expected rejection with ${code}, but the call succeeded.`);
}

describe("accepting real images", () => {
  it("accepts a JPEG", async () => {
    const result = await validateAndNormaliseImage(await jpeg(800, 600), "image/jpeg", 5);

    expect(result.width).toBe(800);
    expect(result.height).toBe(600);
    expect(result.resized).toBe(false);
  });

  it("accepts a PNG and re-encodes it as JPEG", async () => {
    // One output format keeps the provider call uniform regardless of what
    // arrived.
    const result = await validateAndNormaliseImage(await png(400, 400), "image/png", 5);

    expect(result.mediaType).toBe("image/jpeg");
    const decoded = await sharp(result.buffer).metadata();
    expect(decoded.format).toBe("jpeg");
  });

  it("accepts a WebP", async () => {
    const result = await validateAndNormaliseImage(await webp(500, 500), "image/webp", 5);
    expect(result.width).toBe(500);
  });
});

describe("downscaling", () => {
  it("caps the longest edge and preserves the aspect ratio", async () => {
    const result = await validateAndNormaliseImage(await jpeg(4000, 2000), "image/jpeg", 20);

    expect(result.width).toBe(MAX_IMAGE_EDGE_PX);
    expect(result.height).toBe(MAX_IMAGE_EDGE_PX / 2);
    expect(result.resized).toBe(true);
  });

  it("caps a portrait image on its height", async () => {
    const result = await validateAndNormaliseImage(await jpeg(1000, 3000), "image/jpeg", 20);

    expect(result.height).toBe(MAX_IMAGE_EDGE_PX);
    expect(result.width).toBeLessThan(MAX_IMAGE_EDGE_PX);
    expect(result.resized).toBe(true);
  });

  it("does not enlarge a small image", async () => {
    // Upscaling would invent pixels and cost tokens to send them.
    const result = await validateAndNormaliseImage(await jpeg(200, 150), "image/jpeg", 5);

    expect(result.width).toBe(200);
    expect(result.height).toBe(150);
    expect(result.resized).toBe(false);
  });

  it("actually shrinks the payload sent onward", async () => {
    const original = await jpeg(4000, 3000);
    const result = await validateAndNormaliseImage(original, "image/jpeg", 20);

    expect(result.buffer.byteLength).toBeLessThan(original.byteLength);
  });
});

describe("rejecting what is not an image", () => {
  it("rejects a declared type outside the allow-list", async () => {
    const error = await expectRejected(
      () => validateAndNormaliseImage(Buffer.from("GIF89a"), "image/gif", 5),
      "INVALID_IMAGE_TYPE",
    );
    expect(error.message).toMatch(/image\/jpeg/);
  });

  it("rejects an executable renamed to look like a photo", async () => {
    // The whole reason the decode exists. This passes the content-type check
    // and the size check, and is not an image.
    const notAnImage = Buffer.concat([
      Buffer.from("MZ"), // DOS/PE header
      Buffer.alloc(2048, 0x41),
    ]);

    await expectRejected(
      () => validateAndNormaliseImage(notAnImage, "image/jpeg", 5),
      "INVALID_IMAGE_TYPE",
    );
  });

  it("rejects a truncated image", async () => {
    const truncated = (await jpeg(800, 600)).subarray(0, 40);
    await expectRejected(
      () => validateAndNormaliseImage(truncated, "image/jpeg", 5),
      "INVALID_IMAGE_TYPE",
    );
  });

  it("rejects an empty file", async () => {
    await expectRejected(
      () => validateAndNormaliseImage(Buffer.alloc(0), "image/jpeg", 5),
      "INVALID_IMAGE_TYPE",
    );
  });

  it("rejects a real image whose format is not on the allow-list", async () => {
    // A TIFF decodes perfectly well; sharp supporting it is not a reason for
    // this API to accept it.
    const tiff = await solid(100, 100).tiff().toBuffer();
    await expectRejected(
      () => validateAndNormaliseImage(tiff, "image/png", 5),
      "INVALID_IMAGE_TYPE",
    );
  });
});

describe("size limits", () => {
  it("rejects a buffer over the configured cap", async () => {
    const large = await jpeg(3000, 3000);
    const capMb = large.byteLength / (1024 * 1024) / 2;

    const error = await expectRejected(
      () => validateAndNormaliseImage(large, "image/jpeg", capMb),
      "IMAGE_TOO_LARGE",
    );
    expect(error.status).toBe(413);
  });

  it("checks the size before decoding, so a huge file costs no decode", async () => {
    // 20 MB of noise is not a valid image; rejecting it for size rather than
    // for being undecodable proves the cheap check runs first.
    const error = await expectRejected(
      () => validateAndNormaliseImage(Buffer.alloc(20 * 1024 * 1024, 7), "image/jpeg", 5),
      "IMAGE_TOO_LARGE",
    );
    expect(error.code).toBe("IMAGE_TOO_LARGE");
  });
});

describe("privacy", () => {
  it("strips EXIF, so a photo's GPS coordinates are not forwarded to a model", async () => {
    const withExif = await sharp({
      create: { width: 300, height: 200, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .withExif({ IFD0: { Copyright: "Test", Software: "healthify-test" } })
      .jpeg()
      .toBuffer();

    // Confirm the fixture really carries EXIF, so a pass here means something.
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const result = await validateAndNormaliseImage(withExif, "image/jpeg", 5);
    expect((await sharp(result.buffer).metadata()).exif).toBeUndefined();
  });

  it("applies EXIF orientation before discarding it", async () => {
    // Orientation 6 means "rotate 90°". Dropping the tag without applying it
    // would silently sideways every phone photo.
    const rotated = await sharp({
      create: { width: 400, height: 200, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const result = await validateAndNormaliseImage(rotated, "image/jpeg", 5);

    // Landscape in, portrait out — the rotation was baked into the pixels.
    expect(result.height).toBeGreaterThan(result.width);
  });
});
