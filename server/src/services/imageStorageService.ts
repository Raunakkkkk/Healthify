import { v2 as cloudinary } from "cloudinary";
import { env, isCloudinaryConfigured } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * Optional image storage.
 *
 * Cloudinary is a convenience, not a dependency: extraction is about reading
 * numbers off a photo, and it works exactly the same whether or not the photo
 * is kept afterwards. With no credentials configured the upload is skipped and
 * the record simply has no URL — the column is nullable for this reason.
 *
 * This also means a reviewer can run the whole feature without signing up for
 * anything.
 */

let configured = false;

/**
 * Narrows the three optional variables to one value that is either fully
 * present or absent. `isCloudinaryConfigured` already implies all three are
 * set, but implying it is not the same as proving it to the type checker —
 * and under `exactOptionalPropertyTypes` passing a possibly-undefined value
 * into an optional field is an error rather than a silent maybe.
 */
function credentials(): { cloudName: string; apiKey: string; apiSecret: string } | null {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = env;

  if (
    CLOUDINARY_CLOUD_NAME === undefined ||
    CLOUDINARY_API_KEY === undefined ||
    CLOUDINARY_API_SECRET === undefined
  ) {
    return null;
  }

  return {
    cloudName: CLOUDINARY_CLOUD_NAME,
    apiKey: CLOUDINARY_API_KEY,
    apiSecret: CLOUDINARY_API_SECRET,
  };
}

function ensureConfigured(): boolean {
  if (configured) return true;

  const creds = credentials();
  if (creds === null) return false;

  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });
  configured = true;
  return true;
}

export interface StoredImage {
  url: string;
  publicId: string;
}

/**
 * Uploads and returns the URL plus the public id.
 *
 * The public id is stored alongside the URL because deletion requires it. The
 * previous schema kept only the URL, so every uploaded image stayed in remote
 * storage forever with no way to reclaim it.
 *
 * A storage failure never fails the request: the user asked for nutrition, and
 * they get it. The failure is logged and the result carries no URL.
 */
export async function storeImage(buffer: Buffer): Promise<StoredImage | null> {
  if (!isCloudinaryConfigured || !ensureConfigured()) return null;

  try {
    const result = await new Promise<{ secure_url: string; public_id: string }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: "healthify/extractions", resource_type: "image" },
          (error, uploaded) => {
            if (error !== undefined && error !== null) {
              reject(error instanceof Error ? error : new Error(String(error)));
              return;
            }
            if (uploaded === undefined) {
              reject(new Error("Cloudinary returned no result."));
              return;
            }
            resolve({ secure_url: uploaded.secure_url, public_id: uploaded.public_id });
          },
        );
        stream.end(buffer);
      },
    );

    return { url: result.secure_url, publicId: result.public_id };
  } catch (error) {
    logger.warn({ err: error }, "Image storage failed; continuing without a stored image");
    return null;
  }
}
