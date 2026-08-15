import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import DashboardPage from "./DashboardPage";
import ReportsPage from "./ReportsPage";
import type { CalorieTrendPoint, DailySummary, GoalComparison } from "@/types";

/**
 * Does each screen mount at all, in every state it can be in?
 *
 * Narrow on purpose. These do not check layout — jsdom has no layout — and they
 * do not re-test the charts, which have their own suites. They catch the class
 * of bug that unit tests structurally cannot: a page that throws while
 * rendering, which React answers by unmounting the whole tree to a blank
 * screen. Typecheck and lint both pass happily on a component that indexes into
 * an object the API returned as null.
 *
 * The loading and error states are included because they are the states least
 * likely to be opened by hand during development, and therefore the ones most
 * likely to be broken.
 */

const summary: DailySummary = {
  date: "2026-08-15",
  timeZone: "Asia/Kolkata",
  goal: {
    id: crypto.randomUUID(),
    dailyCalories: 2400,
    proteinG: 150,
    carbsG: 250,
    fatG: 75,
    targetWeightKg: null,
    startDate: "2026-08-01",
    endDate: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  },
  hasGoal: true,
  consumed: { calories: 1571, proteinG: 88, carbsG: 180, fatG: 52 },
  remainingCalories: 829,
  progress: { calories: 0.65, proteinG: 0.59, carbsG: 0.72, fatG: 0.69 },
  mealsToday: [],
  byMealType: {
    BREAKFAST: { calories: 353, proteinG: 14, carbsG: 48, fatG: 11 },
    LUNCH: { calories: 690, proteinG: 40, carbsG: 78, fatG: 22 },
    DINNER: { calories: 427, proteinG: 28, carbsG: 44, fatG: 15 },
    SNACK: { calories: 102, proteinG: 6, carbsG: 10, fatG: 4 },
  },
};

const trend: CalorieTrendPoint[] = ["2026-08-14", "2026-08-15"].map((date) => ({
  date,
  calories: 1800,
  proteinG: 90,
  carbsG: 200,
  fatG: 55,
  entryCount: 3,
  calorieTarget: 2400,
}));

const comparison: GoalComparison = {
  daily: trend.map((point) => ({
    date: point.date,
    actual: { calories: 1800, proteinG: 90, carbsG: 200, fatG: 55 },
    target: { calories: 2400, proteinG: 150, carbsG: 250, fatG: 75 },
  })),
  averages: { calories: 1800, proteinG: 90, carbsG: 200, fatG: 55 },
  targets: { calories: 2400, proteinG: 150, carbsG: 250, fatG: 75 },
  progress: { calories: 0.75, proteinG: 0.6, carbsG: 0.8, fatG: 0.73 },
};

const state = {
  isPending: false,
  isError: false,
  error: null as unknown,
  refetch: vi.fn(),
};

const loaded = <T,>(data: T) => ({ ...state, data });
const loading = { ...state, isPending: true, data: undefined };
const failed = { ...state, isError: true, error: new Error("boom"), data: undefined };

const mocks = vi.hoisted(() => ({ mode: { current: "loaded" as "loaded" | "loading" | "error" } }));

vi.mock("@/features/useReports", () => ({
  useDailySummary: () =>
    mocks.mode.current === "loading"
      ? loading
      : mocks.mode.current === "error"
        ? failed
        : loaded(summary),
  useCalorieTrend: () =>
    mocks.mode.current === "loading"
      ? loading
      : mocks.mode.current === "error"
        ? failed
        : loaded(trend),
  useMacroBreakdown: () => (mocks.mode.current === "loading" ? loading : loaded(trend)),
  useMicronutrients: () => (mocks.mode.current === "loading" ? loading : loaded([])),
  useGoalComparison: () =>
    mocks.mode.current === "loading"
      ? loading
      : mocks.mode.current === "error"
        ? failed
        : loaded(comparison),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: (selector: (s: { user: { name: string } }) => unknown) =>
    selector({ user: { name: "Raunak Agarwal" } }),
}));

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

function mount(ui: ReactNode, mode: "loaded" | "loading" | "error" = "loaded") {
  mocks.mode.current = mode;
  return render(<Providers>{ui}</Providers>);
}

describe("page smoke tests", () => {
  it("renders the dashboard with data", () => {
    mount(<DashboardPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Raunak/);
    expect(screen.getByText("Entries today")).toBeInTheDocument();
    expect(screen.getByText(/where today's calories came from/i)).toBeInTheDocument();
  });

  it("renders the dashboard while loading, without inventing zeros", () => {
    mount(<DashboardPage />, "loading");

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText("Entries today")).not.toBeInTheDocument();
  });

  it("offers a retry when the dashboard's request fails", () => {
    mount(<DashboardPage />, "error");

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("renders the reports page with every tab's content mounted", () => {
    mount(<ReportsPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
  });

  it("renders the reports page while loading", () => {
    mount(<ReportsPage />, "loading");

    expect(screen.getByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("reports a failed range request without losing the range selector", () => {
    mount(<ReportsPage />, "error");

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /report range/i })).toBeInTheDocument();
  });
});
