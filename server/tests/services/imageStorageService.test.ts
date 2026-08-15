import { afterEach, describe, expect, it, vi } from "vitest";
import type { Writable } from "node:stream";

/**
 * Storage is optional, and the README promises it.
 *
 * Two claims are made in the docs and in the plan's open-items table: that
 * extraction works with no Cloudinary account, and that a storage failure never
 * fails a request the user actually made — they asked for nutrition, and they
 * get it whether or not the photo is kept. Both were untested; coverage of this
 * file was 11%.
 *
 * Verifying the first one needs a real assertion that *nothing was attempted*,
 * not just that the result was null — returning null after a failed 30-second
 * upload to a misconfigured host would satisfy a weaker test and still make a
 * reviewer with no account wait half a minute per photo.
 */

const uploadStream = vi.hoisted(() => vi.fn());
const configure = vi.hoisted(() => vi.fn());

vi.mock("cloudinary", () => ({
  v2: { config: configure, uploader: { upload_stream: uploadStream } },
}));

/** Loads the service against a specific configuration. */
async function loadService(configured: boolean) {
  vi.resetModules();
  uploadStream.mockReset();
  configure.mockReset();

  // Partial, not wholesale: `config/logger.ts` reads `isTest` from this module
  // at import time, so replacing the whole export map breaks the logger before
  // the service under test is even reached.
  vi.doMock("../../src/config/env.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../src/config/env.js")>();

    return {
      ...actual,
      isCloudinaryConfigured: configured,
      env: {
        ...actual.env,
        ...(configured
          ? {
              CLOUDINARY_CLOUD_NAME: "demo-cloud",
              CLOUDINARY_API_KEY: "key",
              CLOUDINARY_API_SECRET: "secret",
            }
          : {
              CLOUDINARY_CLOUD_NAME: undefined,
              CLOUDINARY_API_KEY: undefined,
              CLOUDINARY_API_SECRET: undefined,
            }),
      },
    };
  });

  return import("../../src/services/imageStorageService.js");
}

/** Stands in for the write stream Cloudinary's uploader returns. */
function respondWith(handler: (callback: UploadCallback) => void) {
  uploadStream.mockImplementation((_options: unknown, callback: UploadCallback) => {
    return { end: () => handler(callback) } as unknown as Writable;
  });
}

type UploadCallback = (
  error: unknown,
  result: { secure_url: string; public_id: string } | undefined,
) => void;

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("../../src/config/env.js");
});

describe("storeImage without Cloudinary credentials", () => {
  it("returns no stored image", async () => {
    const { storeImage } = await loadService(false);

    await expect(storeImage(Buffer.from("jpeg-bytes"))).resolves.toBeNull();
  });

  it("does not attempt an upload at all", async () => {
    const { storeImage } = await loadService(false);

    await storeImage(Buffer.from("jpeg-bytes"));

    // The point of the feature degrading gracefully: no request is made, so
    // extraction is not slowed by a call that was always going to fail.
    expect(uploadStream).not.toHaveBeenCalled();
    expect(configure).not.toHaveBeenCalled();
  });
});

describe("storeImage with credentials", () => {
  it("returns the URL and the public id", async () => {
    const { storeImage } = await loadService(true);
    respondWith((callback) =>
      callback(undefined, {
        secure_url: "https://res.cloudinary.test/healthify/abc.jpg",
        public_id: "healthify/extractions/abc",
      }),
    );

    // The public id is stored because deletion requires it — the previous
    // schema kept only the URL, so every upload was unreclaimable.
    await expect(storeImage(Buffer.from("jpeg-bytes"))).resolves.toEqual({
      url: "https://res.cloudinary.test/healthify/abc.jpg",
      publicId: "healthify/extractions/abc",
    });
  });

  it("configures the client once, however many images are stored", async () => {
    const { storeImage } = await loadService(true);
    respondWith((callback) =>
      callback(undefined, { secure_url: "https://x.test/a.jpg", public_id: "a" }),
    );

    await storeImage(Buffer.from("one"));
    await storeImage(Buffer.from("two"));
    await storeImage(Buffer.from("three"));

    expect(configure).toHaveBeenCalledOnce();
    expect(uploadStream).toHaveBeenCalledTimes(3);
  });

  it("survives an upload error without failing the caller", async () => {
    const { storeImage } = await loadService(true);
    respondWith((callback) => callback(new Error("Rate limit exceeded"), undefined));

    // The user asked for nutrition. Losing the photo is a degraded outcome;
    // losing the extraction because the photo could not be filed is not.
    await expect(storeImage(Buffer.from("jpeg-bytes"))).resolves.toBeNull();
  });

  it("survives a non-Error rejection from the SDK", async () => {
    const { storeImage } = await loadService(true);
    respondWith((callback) => callback("upstream said no", undefined));

    await expect(storeImage(Buffer.from("jpeg-bytes"))).resolves.toBeNull();
  });

  it("survives a success callback that carries no result", async () => {
    const { storeImage } = await loadService(true);
    respondWith((callback) => callback(undefined, undefined));

    // Neither an error nor a result. Without the explicit guard this would
    // read `undefined.secure_url` and throw a TypeError out of the service.
    await expect(storeImage(Buffer.from("jpeg-bytes"))).resolves.toBeNull();
  });

  it("survives the stream throwing synchronously", async () => {
    const { storeImage } = await loadService(true);
    uploadStream.mockImplementation(() => {
      throw new Error("socket closed");
    });

    await expect(storeImage(Buffer.from("jpeg-bytes"))).resolves.toBeNull();
  });
});
