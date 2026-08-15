import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";

/**
 * One flat config for all three workspaces. Rules that apply everywhere live in
 * the base block; the browser/React and Node blocks only add what is specific to
 * their environment, so a rule is never defined in two places.
 */
export default defineConfig([
  globalIgnores([
    "**/dist/**",
    "**/node_modules/**",
    "**/coverage/**",
    "server/src/db/migrations/**",
    // Vendored shadcn/ui primitives — generated code we do not hand-edit.
    "client/src/components/ui/**",
    "client/src/hooks/use-mobile.tsx",
  ]),

  // ---- base: every TypeScript file in the repo --------------------------------
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // `any` is how untyped request data leaked into queries in the original
      // code (see IMPLEMENTATION_PLAN 3.5). Make it a hard error, not a warning.
      "@typescript-eslint/no-explicit-any": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
      "no-var": "error",
    },
  },

  // ---- client: browser + React ------------------------------------------------
  {
    files: ["client/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },

  // ---- server: Node -----------------------------------------------------------
  {
    files: ["server/**/*.ts"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },

  /**
   * ---- files scheduled for rewrite ------------------------------------------
   *
   * Every path below is replaced by a named phase of docs/IMPLEMENTATION_PLAN.md.
   * The rules they violate are correct and the violations are real; the fix is
   * the migration, not a patch to code that is about to be deleted.
   *
   * Turning the rules off here rather than leaving ~60 permanent errors is a
   * deliberate trade: a lint run that is always red is a lint run nobody reads.
   * This block is an inventory of remaining migration debt and should shrink to
   * nothing — if a path here still exists after Phase 7, the plan slipped.
   *
   *   Phase 2  Mongoose models, controllers, routes, validate middleware
   *   Phase 4  reportService (rewritten for timezone correctness)
   *   Phases 5-6  Ollama/LangChain AI code, chat hook
   *   Phase 7  pages and stores (hand-rolled fetching -> TanStack Query),
   *            oversized components (decomposed)
   */
  {
    files: [
      // Phase 2 — Postgres cutover
      "server/src/models/**/*.ts",
      "server/src/controllers/**/*.ts",
      "server/src/routes/{auth,goals,entries,reports,ai,user}.ts",
      "server/src/middleware/validate.ts",
      "server/src/config/db.ts",
      // Phase 4 — reports rewritten in SQL
      "server/src/services/reportService.ts",
      // Phases 5-6 — Gemini replaces Ollama
      "server/src/ai/**/*.ts",
      "client/src/hooks/useNutriChat.ts",
      // Phase 7 — server state moves to TanStack Query, so `set-state-in-effect`
      // is diagnosing exactly the pattern the migration removes.
      "client/src/pages/**/*.tsx",
      "client/src/store/**/*.ts",
      "client/src/lib/api.ts",
      // Phase 7 — decomposition targets: 888, 489 and 415 lines respectively.
      "client/src/components/goals/GoalForm.tsx",
      "client/src/components/meals/FoodEntryForm.tsx",
      "client/src/components/meals/ImageUpload.tsx",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "no-console": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
    },
  },

  /**
   * ---- CLI entry points -----------------------------------------------------
   * These are run by hand and their whole job is to report to the operator, so
   * stdout is the interface. The structured logger is wrong here: it can be
   * silenced by LOG_LEVEL, and a migration result or a set of demo credentials
   * must always be visible.
   */
  {
    files: ["server/src/db/seed.ts", "server/src/db/migrate.ts"],
    rules: { "no-console": "off" },
  },

  // ---- tests: relax the rules that only make sense in production code ---------
  {
    files: ["**/*.test.{ts,tsx}", "**/tests/**/*.{ts,tsx}"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },

  // Must stay last: turns off every stylistic rule Prettier owns.
  prettier,
]);
