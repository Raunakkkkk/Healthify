import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useFoodEntryForm } from "./useFoodEntryForm";
import type { ExtractionResultDto, FoodEntryDto } from "@/types";

const createEntry = vi.fn();
const updateEntry = vi.fn();

vi.mock("@/features/useEntries", () => ({
  useCreateEntry: () => ({ mutate: createEntry, isPending: false }),
  useUpdateEntry: () => ({ mutate: updateEntry, isPending: false }),
}));

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function setup(editEntry: FoodEntryDto | null = null) {
  return renderHook(() => useFoodEntryForm({ editEntry, defaultMeal: "LUNCH", onSaved: vi.fn() }), {
    wrapper,
  });
}

const submitEvent = { preventDefault: vi.fn() } as unknown as React.FormEvent;

const extraction: ExtractionResultDto = {
  extraction: {
    foodName: "Grilled salmon",
    extractionType: "ESTIMATE",
    quantity: 1,
    unit: "fillet",
    calories: 412,
    proteinG: 40,
    carbsG: 0,
    fatG: 27,
    micronutrients: {},
    confidence: 0.72,
    notes: null,
  },
  image: { id: "3f2a9c14-8b7d-4e51-9a63-0c5d7e18f240", url: "https://example.test/a.jpg" },
  provider: "mock",
};

const existing: FoodEntryDto = {
  id: "entry-1",
  foodName: "Poha",
  mealType: "BREAKFAST",
  quantity: 1,
  unit: "bowl",
  calories: 250,
  proteinG: 5,
  carbsG: 45,
  fatG: 6,
  micronutrients: {},
  consumedAt: "2026-08-15T03:30:00.000Z",
  source: "MANUAL",
  aiConfidence: null,
  imageId: null,
  createdAt: "2026-08-15T03:31:00.000Z",
  updatedAt: "2026-08-15T03:31:00.000Z",
};

beforeEach(() => {
  createEntry.mockReset();
  updateEntry.mockReset();
});

describe("useFoodEntryForm", () => {
  it("starts on search for a new entry and on the fields for an edit", () => {
    expect(setup().result.current.mode).toBe("search");
    expect(setup(existing).result.current.mode).toBe("manual");
  });

  it("does not save anything when an extraction is applied", () => {
    const { result } = setup();

    act(() => result.current.applyExtraction(extraction));

    // The critical property of the AI flow: extraction fills the form, the
    // user still presses save. Nothing is persisted on the model's say-so.
    expect(createEntry).not.toHaveBeenCalled();
    expect(result.current.form.foodName).toBe("Grilled salmon");
    expect(result.current.form.calories).toBe("412");
    expect(result.current.mode).toBe("manual");
  });

  it("sends the imageId when saving an extracted draft, so provenance is derivable", () => {
    const { result } = setup();

    act(() => result.current.applyExtraction(extraction));
    act(() => result.current.submit(submitEvent));

    expect(result.current.errors).toEqual({});
    expect(createEntry).toHaveBeenCalledOnce();
    expect(createEntry.mock.calls[0]?.[0]).toMatchObject({
      foodName: "Grilled salmon",
      imageId: "3f2a9c14-8b7d-4e51-9a63-0c5d7e18f240",
    });
  });

  it("drops the extraction when the user goes back to search", () => {
    const { result } = setup();

    act(() => result.current.applyExtraction(extraction));
    act(() => result.current.backToSearch());

    // Otherwise a hand-typed meal keeps an "AI-estimated" banner and an
    // imageId from an attempt the user abandoned.
    expect(result.current.extracted).toBeNull();
  });

  it("does not attach an imageId to a food picked from the search list", () => {
    const { result } = setup();

    act(() => result.current.applyExtraction(extraction));
    act(() =>
      result.current.selectFood({
        name: "Idli",
        category: "grain",
        quantity: 2,
        unit: "piece",
        calories: 78,
        protein: 2,
        carbs: 17,
        fats: 0.2,
        micronutrients: {},
      }),
    );
    act(() => result.current.submit(submitEvent));

    // Asserted before the negative one: `expect(undefined).not.toHaveProperty`
    // passes, so without this the test would still be green if nothing saved
    // at all — which is the failure it exists to catch.
    expect(createEntry).toHaveBeenCalledOnce();
    expect(createEntry.mock.calls[0]?.[0]).not.toHaveProperty("imageId");
  });

  it("reports validation failures per field instead of submitting", () => {
    const { result } = setup();

    act(() => result.current.setMode("manual"));
    act(() => result.current.submit(submitEvent));

    expect(createEntry).not.toHaveBeenCalled();
    expect(Object.keys(result.current.errors)).toContain("foodName");
  });

  it("clears a field's error as soon as that field is edited", () => {
    const { result } = setup();

    act(() => result.current.setMode("manual"));
    act(() => result.current.submit(submitEvent));
    expect(result.current.errors.foodName).toBeDefined();

    act(() => result.current.setField("foodName", "Dosa"));

    // Leaving the message under an input the user is actively fixing reads as
    // though the fix did not take.
    expect(result.current.errors.foodName).toBeUndefined();
  });

  it("updates rather than creates when editing", () => {
    const { result } = setup(existing);

    act(() => result.current.submit(submitEvent));

    expect(createEntry).not.toHaveBeenCalled();
    expect(updateEntry).toHaveBeenCalledOnce();
    expect(updateEntry.mock.calls[0]?.[0]).toMatchObject({ id: "entry-1" });
  });

  it("treats blank macros as zero rather than as NaN", () => {
    const { result } = setup();

    act(() => result.current.setMode("manual"));
    act(() => {
      result.current.setField("foodName", "Black coffee");
      result.current.setField("calories", "5");
    });
    act(() => result.current.submit(submitEvent));

    expect(createEntry.mock.calls[0]?.[0]).toMatchObject({ proteinG: 0, carbsG: 0, fatG: 0 });
  });
});
