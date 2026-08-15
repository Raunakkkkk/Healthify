import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { foodEntries, healthGoals, imageUploads, users } from "../../src/db/schema/index.js";
import { closeTestDb, expectConstraintViolation, makeUser, withRollback } from "./helpers.js";

afterAll(async () => {
  await closeTestDb();
});

/** A valid entry, so each test can vary exactly one field. */
function entryFor(userId: string, overrides: Partial<typeof foodEntries.$inferInsert> = {}) {
  return {
    userId,
    foodName: "Test food",
    mealType: "LUNCH" as const,
    quantity: 1,
    unit: "plate",
    calories: 500,
    proteinG: 20,
    carbsG: 60,
    fatG: 15,
    consumedAt: new Date("2026-08-15T12:00:00Z"),
    ...overrides,
  };
}

function goalFor(userId: string, overrides: Partial<typeof healthGoals.$inferInsert> = {}) {
  return {
    userId,
    dailyCalories: 2400,
    proteinG: 150,
    carbsG: 250,
    fatG: 75,
    startDate: "2026-08-01",
    endDate: null,
    ...overrides,
  };
}

describe("users", () => {
  it("rejects a mixed-case email so lookups cannot silently miss", async () => {
    await withRollback(async (tx) => {
      await expectConstraintViolation("users_email_lowercase", () =>
        tx.insert(users).values(makeUser({ email: "Mixed.Case@Example.com" })),
      );
    });
  });

  it("rejects a duplicate email", async () => {
    await withRollback(async (tx) => {
      const user = makeUser();
      await tx.insert(users).values(user);
      await expectConstraintViolation("users_email_unique", () =>
        tx.insert(users).values({ ...makeUser(), email: user.email }),
      );
    });
  });

  it("rejects a blank name", async () => {
    await withRollback(async (tx) => {
      await expectConstraintViolation("users_name_not_blank", () =>
        tx.insert(users).values(makeUser({ name: "   " })),
      );
    });
  });

  it("rejects something that is not an email address", async () => {
    await withRollback(async (tx) => {
      await expectConstraintViolation("users_email_shape", () =>
        tx.insert(users).values(makeUser({ email: "not-an-email" })),
      );
    });
  });
});

describe("health_goals overlap constraint", () => {
  it("rejects two goals covering the same day", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const userId = user!.id;

      await tx
        .insert(healthGoals)
        .values(goalFor(userId, { startDate: "2026-01-01", endDate: "2026-06-30" }));

      await expectConstraintViolation("health_goals_no_overlap", () =>
        tx
          .insert(healthGoals)
          .values(goalFor(userId, { startDate: "2026-06-30", endDate: "2026-12-31" })),
      );
    });
  });

  it("allows goals that meet end-to-start on consecutive days", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const userId = user!.id;

      await tx
        .insert(healthGoals)
        .values(goalFor(userId, { startDate: "2026-01-01", endDate: "2026-06-30" }));
      await tx
        .insert(healthGoals)
        .values(goalFor(userId, { startDate: "2026-07-01", endDate: "2026-12-31" }));

      const rows = await tx.select().from(healthGoals).where(eq(healthGoals.userId, userId));
      expect(rows).toHaveLength(2);
    });
  });

  it("treats an open-ended goal as covering all future days", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const userId = user!.id;

      await tx
        .insert(healthGoals)
        .values(goalFor(userId, { startDate: "2026-01-01", endDate: null }));

      // Without COALESCE(end_date, 'infinity') in the constraint this would be
      // accepted, and "the goal in force in 2027" would be ambiguous.
      await expectConstraintViolation("health_goals_no_overlap", () =>
        tx.insert(healthGoals).values(goalFor(userId, { startDate: "2027-05-01", endDate: null })),
      );
    });
  });

  it("scopes the constraint per user", async () => {
    await withRollback(async (tx) => {
      const [a] = await tx.insert(users).values(makeUser()).returning();
      const [b] = await tx.insert(users).values(makeUser()).returning();

      await tx.insert(healthGoals).values(goalFor(a!.id, { startDate: "2026-01-01" }));
      // Identical range, different user — must be allowed.
      await tx.insert(healthGoals).values(goalFor(b!.id, { startDate: "2026-01-01" }));

      const rows = await tx.select().from(healthGoals);
      expect(rows.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("rejects an end date before the start date", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("health_goals_range_ordered", () =>
        tx
          .insert(healthGoals)
          .values(goalFor(user!.id, { startDate: "2026-06-01", endDate: "2026-05-01" })),
      );
    });
  });

  it("rejects a non-positive calorie target", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("health_goals_calories_positive", () =>
        tx.insert(healthGoals).values(goalFor(user!.id, { dailyCalories: 0 })),
      );
    });
  });
});

describe("food_entries constraints", () => {
  it("rejects a zero quantity", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("food_entries_quantity_positive", () =>
        tx.insert(foodEntries).values(entryFor(user!.id, { quantity: 0 })),
      );
    });
  });

  it("rejects negative calories", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("food_entries_calories_range", () =>
        tx.insert(foodEntries).values(entryFor(user!.id, { calories: -1 })),
      );
    });
  });

  it("rejects an absurd calorie count, which is the shape a bad AI reading takes", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("food_entries_calories_range", () =>
        tx.insert(foodEntries).values(entryFor(user!.id, { calories: 99999 })),
      );
    });
  });

  it("rejects a blank food name", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("food_entries_name_not_blank", () =>
        tx.insert(foodEntries).values(entryFor(user!.id, { foodName: "  " })),
      );
    });
  });

  it("rejects a confidence score on a hand-typed entry", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("food_entries_manual_has_no_confidence", () =>
        tx.insert(foodEntries).values(entryFor(user!.id, { source: "MANUAL", aiConfidence: 0.9 })),
      );
    });
  });

  it("accepts a confidence score on an AI extraction", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const [row] = await tx
        .insert(foodEntries)
        .values(entryFor(user!.id, { source: "AI_IMAGE", aiConfidence: 0.76 }))
        .returning();

      expect(row?.aiConfidence).toBe(0.76);
    });
  });

  it("accepts a chat entry with no confidence score", async () => {
    // A chat-logged meal is machine-created but usually has no uncertainty to
    // report, so requiring confidence for every non-manual source would be wrong.
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const [row] = await tx
        .insert(foodEntries)
        .values(entryFor(user!.id, { source: "CHAT" }))
        .returning();

      expect(row?.source).toBe("CHAT");
      expect(row?.aiConfidence).toBeNull();
    });
  });

  it("rejects a confidence score outside 0..1", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      await expectConstraintViolation("food_entries_ai_confidence_range", () =>
        tx
          .insert(foodEntries)
          .values(entryFor(user!.id, { source: "AI_IMAGE", aiConfidence: 1.5 })),
      );
    });
  });

  it("stores and returns micronutrients as numbers, not strings", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const [row] = await tx
        .insert(foodEntries)
        .values(entryFor(user!.id, { micronutrients: { sodium_mg: 420, iron_mg: 2.5 } }))
        .returning();

      expect(row?.micronutrients).toEqual({ sodium_mg: 420, iron_mg: 2.5 });
      // numeric columns are configured with mode: "number"; without that they
      // come back as strings and every sum in the app becomes concatenation.
      expect(typeof row?.calories).toBe("number");
      expect(typeof row?.proteinG).toBe("number");
    });
  });
});

describe("referential integrity", () => {
  it("removes a user's entries and goals when the user is deleted", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const userId = user!.id;

      await tx.insert(healthGoals).values(goalFor(userId));
      await tx.insert(foodEntries).values(entryFor(userId));

      await tx.delete(users).where(eq(users.id, userId));

      expect(
        await tx.select().from(foodEntries).where(eq(foodEntries.userId, userId)),
      ).toHaveLength(0);
      expect(
        await tx.select().from(healthGoals).where(eq(healthGoals.userId, userId)),
      ).toHaveLength(0);
    });
  });

  it("keeps the entry but clears image_id when the image is deleted", async () => {
    await withRollback(async (tx) => {
      const [user] = await tx.insert(users).values(makeUser()).returning();
      const [image] = await tx
        .insert(imageUploads)
        .values({ userId: user!.id, url: "https://example.com/a.jpg", confidence: 0.8 })
        .returning();

      const [entry] = await tx
        .insert(foodEntries)
        .values(entryFor(user!.id, { source: "AI_IMAGE", aiConfidence: 0.8, imageId: image!.id }))
        .returning();

      await tx.delete(imageUploads).where(eq(imageUploads.id, image!.id));

      const [after] = await tx.select().from(foodEntries).where(eq(foodEntries.id, entry!.id));
      // Losing the photo must not lose the nutrition data the user logged.
      expect(after).toBeDefined();
      expect(after?.imageId).toBeNull();
    });
  });

  it("rejects an entry for a user that does not exist", async () => {
    await withRollback(async (tx) => {
      await expectConstraintViolation("food_entries_user_id_users_id_fk", () =>
        tx.insert(foodEntries).values(entryFor("00000000-0000-0000-0000-000000000000")),
      );
    });
  });
});
