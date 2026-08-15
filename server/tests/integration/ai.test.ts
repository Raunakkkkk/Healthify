import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nutritionExtractionSchema } from "@healthify/shared";
import { API_PREFIX, createApp } from "../../src/app.js";
import { closeDatabase } from "../../src/db/client.js";
import { closeTestDb } from "./helpers.js";

/**
 * The extraction endpoint, end to end against a real Postgres.
 *
 * These run against the **mock provider**, which is the default — no API key,
 * no network. That is deliberate: the mock is a real provider selected by
 * configuration, so the request path exercised here is the same one Gemini
 * runs through. Only the source of the numbers differs.
 */
const app = createApp();

interface Actor {
  token: string;
  userId: string;
}

let counter = 0;

async function registerActor(): Promise<Actor> {
  counter += 1;
  const response = await request(app)
    .post(`${API_PREFIX}/auth/register`)
    .send({
      name: "AI Test User",
      email: `ai-test-${counter}-${Date.now()}@example.com`,
      password: "correct horse battery",
    });

  expect(response.status).toBe(201);
  return { token: response.body.token, userId: response.body.user.id };
}

function photo(width = 640, height = 480): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 150, b: 90 } },
  })
    .jpeg()
    .toBuffer();
}

function extract(actor: Actor, buffer: Buffer, filename = "meal.jpg", type = "image/jpeg") {
  return request(app)
    .post(`${API_PREFIX}/ai/extract-nutrition`)
    .set("Authorization", `Bearer ${actor.token}`)
    .attach("image", buffer, { filename, contentType: type });
}

let alice: Actor;

beforeAll(async () => {
  alice = await registerActor();
}, 60_000);

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("extracting nutrition from an image", () => {
  it("returns a validated extraction", async () => {
    const response = await extract(alice, await photo());

    expect(response.status).toBe(200);
    // Parsed with the shared schema rather than spot-checked: the response is
    // the contract, and this asserts all of it at once.
    expect(nutritionExtractionSchema.safeParse(response.body.extraction).success).toBe(true);
  });

  it("names the provider, so sample data is never mistaken for a real reading", async () => {
    const response = await extract(alice, await photo());
    expect(response.body.provider).toBe("mock");
  });

  it("records the upload and returns its id", async () => {
    const response = await extract(alice, await photo());

    expect(response.body.image).not.toBeNull();
    expect(response.body.image.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("returns no image URL when storage is not configured", async () => {
    // Cloudinary is optional; extraction works without it and the row simply
    // has no URL. Asserted rather than assumed, because the alternative is a
    // hard dependency on a third-party signup to use the feature at all.
    const response = await extract(alice, await photo());
    expect(response.body.image.url).toBeNull();
  });

  it("accepts PNG and WebP as well as JPEG", async () => {
    const png = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .png()
      .toBuffer();
    const webp = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 4, g: 5, b: 6 } },
    })
      .webp()
      .toBuffer();

    expect((await extract(alice, png, "label.png", "image/png")).status).toBe(200);
    expect((await extract(alice, webp, "label.webp", "image/webp")).status).toBe(200);
  });

  it("accepts a large photo by downscaling it rather than refusing", async () => {
    const large = await photo(4000, 3000);
    expect(large.byteLength).toBeGreaterThan(0);

    const response = await extract(alice, large);
    expect(response.status).toBe(200);
  });

  it("is deterministic for the same image", async () => {
    const image = await photo(512, 512);

    const first = await extract(alice, image);
    const second = await extract(alice, image);

    expect(first.body.extraction).toEqual(second.body.extraction);
  });
});

describe("extraction cannot create a food entry", () => {
  it("leaves the user's entry list untouched", async () => {
    // The single most important property of this endpoint. The AI proposes;
    // the user commits. `extractionService` has no food-entry repository in
    // scope, so this is enforced by the dependency graph — this test asserts
    // the resulting behaviour from outside.
    const actor = await registerActor();

    const before = await request(app)
      .get(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`);
    expect(before.body.total).toBe(0);

    const extraction = await extract(actor, await photo());
    expect(extraction.status).toBe(200);

    const after = await request(app)
      .get(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`);

    expect(after.body.total).toBe(0);
    expect(after.body.items).toHaveLength(0);
  });

  it("returns no entry id, because there is no entry", async () => {
    const response = await extract(alice, await photo());

    expect(response.body).not.toHaveProperty("entryId");
    expect(response.body).not.toHaveProperty("entry");
  });

  it("lets the user save the draft explicitly, which is the only way an entry appears", async () => {
    const actor = await registerActor();
    const draft = await extract(actor, await photo());
    const { extraction, image } = draft.body;

    const created = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`)
      .send({
        foodName: extraction.foodName,
        mealType: "LUNCH",
        quantity: extraction.quantity,
        unit: extraction.unit,
        calories: extraction.calories,
        proteinG: extraction.proteinG,
        carbsG: extraction.carbsG,
        fatG: extraction.fatG,
        micronutrients: extraction.micronutrients,
        consumedAt: "2026-08-15T12:00:00Z",
        imageId: image.id,
      });

    expect(created.status).toBe(201);
    expect(created.body.imageId).toBe(image.id);
  });

  it("marks a saved draft as AI-derived, using the stored extraction's confidence", async () => {
    // Provenance is derived from the image row, which the server has verified
    // belongs to this user — not taken from the request. That is what makes
    // "how much of this data did the model produce?" answerable.
    const actor = await registerActor();
    const draft = await extract(actor, await photo());

    const created = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`)
      .send({
        foodName: draft.body.extraction.foodName,
        mealType: "LUNCH",
        quantity: draft.body.extraction.quantity,
        unit: draft.body.extraction.unit,
        calories: draft.body.extraction.calories,
        consumedAt: "2026-08-15T12:00:00Z",
        imageId: draft.body.image.id,
      });

    expect(created.status).toBe(201);
    expect(created.body.source).toBe("AI_IMAGE");
    expect(created.body.aiConfidence).toBeCloseTo(draft.body.extraction.confidence, 2);
  });

  it("still records a hand-typed entry as manual", async () => {
    const actor = await registerActor();

    const created = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`)
      .send({
        foodName: "Typed by hand",
        mealType: "DINNER",
        quantity: 1,
        unit: "plate",
        calories: 400,
        consumedAt: "2026-08-15T19:00:00Z",
      });

    expect(created.status).toBe(201);
    expect(created.body.source).toBe("MANUAL");
    expect(created.body.aiConfidence).toBeNull();
  });

  it("does not let a client forge an AI badge", async () => {
    // `source` and `aiConfidence` are not request fields at all — the schema
    // rejects unknown keys, so this fails before any rule is consulted.
    const actor = await registerActor();

    const attempt = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`)
      .send({
        foodName: "Claims to be AI",
        mealType: "LUNCH",
        quantity: 1,
        unit: "plate",
        calories: 400,
        consumedAt: "2026-08-15T12:00:00Z",
        source: "AI_IMAGE",
        aiConfidence: 0.99,
      });

    expect(attempt.status).toBe(422);
  });
});

describe("rejecting bad uploads", () => {
  it("rejects a file that is not an image, whatever it claims to be", async () => {
    const notAnImage = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(4096, 0x41)]);
    const response = await extract(alice, notAnImage, "payload.jpg", "image/jpeg");

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("INVALID_IMAGE_TYPE");
  });

  it("rejects a content type outside the allow-list", async () => {
    const response = await extract(alice, Buffer.from("GIF89a"), "anim.gif", "image/gif");

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("INVALID_IMAGE_TYPE");
  });

  it("rejects a request with no file at all", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/ai/extract-nutrition`)
      .set("Authorization", `Bearer ${alice.token}`);

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("INVALID_IMAGE_TYPE");
  });

  it("rejects an oversized upload with the error envelope, not multer's own shape", async () => {
    // AI_MAX_IMAGE_MB defaults to 5. Random bytes do not compress, so this is
    // reliably over the limit.
    const oversized = Buffer.alloc(6 * 1024 * 1024);
    for (let index = 0; index < oversized.length; index += 1) {
      oversized[index] = index % 251;
    }

    const response = await extract(alice, oversized);

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("IMAGE_TOO_LARGE");
    expect(response.body.error.message).toMatch(/5 MB/);
  });

  it("rejects an empty file", async () => {
    const response = await extract(alice, Buffer.alloc(0), "empty.jpg");
    expect(response.status).toBe(415);
  });

  it("requires authentication", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/ai/extract-nutrition`)
      .attach("image", await photo(), { filename: "meal.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(401);
  });
});

describe("upload isolation", () => {
  const borrowed = (imageId: string) => ({
    foodName: "Borrowed image",
    mealType: "LUNCH",
    quantity: 1,
    unit: "plate",
    calories: 300,
    consumedAt: "2026-08-15T12:00:00Z",
    imageId,
  });

  it("refuses to attach another user's image to an entry", async () => {
    // `imageId` is one of the few client-settable fields that references
    // another row. Without an ownership check, any user could point an entry at
    // a stranger's upload and read their extraction and photo URL through it.
    const owner = await registerActor();
    const stranger = await registerActor();

    const draft = await extract(owner, await photo());
    const attempt = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send(borrowed(draft.body.image.id));

    expect(attempt.status).toBe(422);
    expect(attempt.body.error.details[0].field).toBe("imageId");
  });

  it("refuses to move an existing entry onto another user's image", async () => {
    // The PATCH path needs the same check as the create path, or the rule is
    // enforced on the way in and bypassed one request later.
    const owner = await registerActor();
    const stranger = await registerActor();

    const draft = await extract(owner, await photo());
    const own = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send({ ...borrowed(draft.body.image.id), imageId: undefined });
    expect(own.status).toBe(201);

    const attempt = await request(app)
      .patch(`${API_PREFIX}/food-entries/${own.body.id}`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send({ imageId: draft.body.image.id });

    expect(attempt.status).toBe(422);
  });

  it("accepts an image the caller does own", async () => {
    // The check must not be so blunt that it breaks the real flow.
    const actor = await registerActor();
    const draft = await extract(actor, await photo());

    const created = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`)
      .send(borrowed(draft.body.image.id));

    expect(created.status).toBe(201);
  });

  it("rejects an image id that does not exist at all", async () => {
    const attempt = await request(app)
      .post(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send(borrowed("00000000-0000-4000-8000-000000000000"));

    expect(attempt.status).toBe(422);
  });
});

describe("chat during its own migration", () => {
  it("reports chat as unavailable without implying extraction is broken", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/ai/chat`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ message: "what did I eat today?" });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("AI_UNAVAILABLE");
    expect(response.body.error.message).toMatch(/image extraction.*unaffected/is);
  });
});
