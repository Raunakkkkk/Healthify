# Healthify AI — Execution Plan (v2)

> **Status:** Re-planned against the existing `Healthify-AI` codebase. Phase 0 not started.
> **Requirements source of truth:** `Typeface India_Project Assignment.pdf` (verbatim requirements reproduced in §1).
> **Design reference:** `personal_calorie_tracker_implementation_plan.md`.
> **This document:** the decision-locked execution plan. Where any of the three disagree, this document wins and says why.
> **Supersedes:** v1, which targeted FastAPI + Python + Neon + Next.js. That stack was abandoned in favour of hardening the existing TypeScript codebase — see §2.
> **Last updated:** 2026-08-15

---

## 1. What the assignment actually requires

Reproduced so no requirement is lost in translation. Every line below is graded.

**Mandatory**

| # | Requirement | Status in the existing repo |
|---|---|---|
| R1 | Goal setting — calorie target, protein/carb/fat targets, weight goal | Built |
| R2 | Meal entry grouped by meal type (Breakfast, Lunch, Dinner, Snacks) with food name, quantity, calories, macros, micros | Built |
| R3 | Time-range listing, filterable by date and meal type | Built |
| R4 | Nutrition reports & graphs — weekly calorie trend, macro breakdown by day/week, micronutrient summary, goal vs actual | Built, **two correctness bugs** (§3) |
| R5 | AI-powered calorie extraction from a photo (label or plate) | Built on local Ollama — being replaced (§2) |
| D1 | APIs separate from frontend; frontend talks to backend **exclusively** through APIs | Satisfied at runtime, muddled by repo layout (§4) |
| D2 | Persist all food entries, goals, and user data in a database | Built on MongoDB — being replaced (§2) |
| D3 | **Pagination in all list APIs** | Entries and goals paginated; report and chat-history endpoints are not |

**Bonus**

| # | Requirement | Decision |
|---|---|---|
| B1 | Conversational chat interface driving all app actions via natural language | **In scope.** Built with a LangGraph ReAct agent; being re-pointed at Gemini. |
| B2 | Multi-user support — signup, login, private data | **In scope.** JWT auth built; being hardened and isolation-tested. |
| B3 | Bulk import via PDF | **Out of scope.** Documented as an explicit non-goal in the README with the reasoning. |

**Graded on code quality:** clean code, modularity, documentation (README with setup + assumptions), error handling and input validation, and comments on non-obvious logic. The assignment says this "will play a significant role" — §9 treats it as a deliverable, not a chore.

---

## 2. Locked decisions

Confirmed before planning. Not open for re-litigation mid-build unless something breaks.

| Area | Decision | Consequence |
|---|---|---|
| Backend framework | **Keep Express 4 + TypeScript** | No rewrite. Effort goes into data layer, correctness, tests and docs instead of re-creating working features. |
| Frontend framework | **Keep React 19 + Vite + React Router 7** | No Next.js migration. Existing pages, charts and chat UI are retained and refactored in place. |
| Database | **Supabase Postgres**, replacing MongoDB | The single largest change. Every model, query and aggregation is rewritten. |
| ORM / migrations | **Drizzle ORM + postgres.js**, migrations via **drizzle-kit** | Typed schema in TypeScript, real versioned SQL migration files, type inference flowing into the API layer. |
| AI provider | **Google Gemini** behind a provider interface, with a deterministic **mock as the default** | App and its whole test suite run with no API key. Ollama is removed. |
| Image storage | **Cloudinary**, retained | Existing integration kept. Requires 3 env vars; the AI flow degrades gracefully without them. |
| Auth | **JWT, already built** — hardened, not rebuilt | No auth phase; hardening folds into Phases 2–3 and isolation tests into Phase 8. |
| Scope | Mandatory + B1 (chat) + B2 (multi-user). **B3 (PDF import) descoped.** | Documented as a non-goal. |
| Git | **Local commits only, no push.** Author identity set repo-locally to match existing history. | `origin` remains configured but is never pushed to. One commit per phase. |
| Testing | **Vitest** on both sides; **Supertest** for API integration tests against a real Postgres | One test runner, one config style, one mental model across the repo. |
| Deployment | Phase 10, optional | Build 12-factor from Phase 0 so this stays config, not refactor. |

---

## 3. What is wrong with the code today

Found by reading it. These are the reasons the phases below exist. All are stack-independent — none of them are "the code is in the wrong language."

### Correctness

**3.1 — Reports return all zeros outside UTC.** `server/src/services/reportService.ts`. MongoDB groups by `$dateToString` on `$timestamp`, which formats in **UTC**. The gap-filling loop then builds its keys from a **local-midnight** `Date` passed through `.toISOString()`. At UTC+5:30, local midnight is 18:30 the previous day in UTC, so the loop emits keys one day behind the aggregation's keys. They never match, and every day renders as 0. This is the single most damaging bug in the repo: the flagship reports screen is silently empty on the machine of anyone in India.

**3.2 — Micronutrient daily average is hardcoded to a 7-day week.** `reportService.ts:136` divides the range total by the literal `7` regardless of the actual range length. A 30-day range reports a daily average roughly 4× too low.

**3.3 — Goal resolution ignores per-day validity.** `getGoalVsActual` picks one goal overlapping the range and applies its targets to every day, so a target changed mid-range is reported wrongly for the days before the change.

### Security & validation

**3.4 — Mass assignment.** `entryController.ts:55` spreads `req.body` straight into `FoodEntry.create({...req.body, userId})`. Any field in the schema can be set by the client, including `source` and `imageId`. `updateEntry` does the same with `findOneAndUpdate(..., req.body)`.

**3.5 — Untyped query filters.** `const filter: any = { userId }` discards every type guarantee at exactly the point where user input meets the database.

**3.6 — `parseInt` without a radix or NaN guard.** `parseInt(page)` on `?page=abc` yields `NaN`; `Math.max(1, NaN)` is `NaN`, and the skip calculation silently produces garbage rather than a 400.

### Contract & error handling

**3.7 — Two competing error shapes.** The central handler emits `{ "error": "message" }`, but controllers also return `res.status(404).json({ error: "Entry not found" })` inline. There is no machine-readable code, no field-level detail, and no request correlation ID — so a frontend cannot distinguish error causes without string-matching English prose.

**3.8 — Errors are logged with `console.error` and the message only.** No stack, no request context, no structured output. Debugging a production failure means guessing.

### Modularity — explicitly graded

**3.9 — Monolithic components.** `GoalForm.tsx` is **888 lines**. `components/ui/sidebar.tsx` is 706 (vendored, acceptable). `FoodEntryForm.tsx` 489, `ImageUpload.tsx` 415, `ChatPanel.tsx` 366, `agent.ts` 545. The assignment says, in these words, "Avoid monolithic code."

**3.10 — Server state lives in Zustand stores.** `entryStore`, `goalStore` and `chatStore` are hand-rolled caches with manual loading and error flags, refetch calls, and no invalidation strategy. This is client-state tooling doing server-state work.

**3.11 — Business logic in controllers.** There is a `services/` directory containing only `reportService`. Entries, goals, auth and AI controllers talk to Mongoose models directly, so there is no layer where a rule can be tested without an HTTP request.

### Operability

**3.12 — No tests.** Zero. Not one file.

**3.13 — No `.env.example`,** although the README instructs `cp .env.example .env`. **A reviewer cannot start this application by following its own README.** This is the highest-severity documentation defect.

**3.14 — Ollama setup burden.** Running the AI features requires installing Ollama and pulling ~13 GB of model weights. Without them, the flagship AI feature fails. It also cannot be deployed to any free tier.

**3.15 — Inconsistent project identity.** The repo is `Healthify-AI`, the README says "NutriTrack", `package.json` says `typeface-assignment`. Small, but it is the first thing a reviewer sees.

---

## 4. Deliberate deviations, and why

Each is a reviewer-facing decision that belongs in the README.

| # | Default / current approach | This plan does | Why |
|---|---|---|---|
| 1 | Frontend and backend types drift, maintained by hand | **A `shared/` workspace package** exporting Zod schemas and their inferred types, consumed by both sides | Both halves are TypeScript. One Zod schema validates the request on the server *and* types the client call *and* validates the form. Drift becomes a compile error. This is strictly better than the OpenAPI codegen v1 planned, and it is only possible because we kept one language. |
| 2 | Frontend at repo root, backend nested in `server/` | **`client/` + `server/` + `shared/` under npm workspaces** | The assignment's first architectural requirement is that APIs are separate from frontend code. The layout should state that at a glance, and one `npm install` should bootstrap everything. |
| 3 | Micronutrients: free-form `Map<string, number>` | **JSONB validated against a canonical 12-key catalog** | Free-form keys make the micronutrient report meaningless — `sodium_mg`, `sodium` and `Sodium` become three rows that never sum. The catalog is a shared constant, not a table: the schema stays flexible, the aggregation stays correct. |
| 4 | Report days bucketed in UTC | Day boundaries computed **in an explicit timezone** (`tz` query param, default `APP_TIMEZONE`) via `date_trunc('day', consumed_at AT TIME ZONE $tz)` | Fixes 3.1 at the root rather than patching the symptom. `consumed_at` is `timestamptz`; grouping in UTC misfiles every late-evening meal. |
| 5 | AI returns a flat nutrition object | Adds **`extraction_type: LABEL \| ESTIMATE`** and `notes` | Reading a printed nutrition label and guessing a plate's contents have completely different trust levels. The UI must say so, which means the distinction has to exist in the data, not just in the copy. |
| 6 | AI requires a running local model | **Mock provider is the default**; Gemini is opt-in via one env var | The whole AI flow — including its tests — works with zero setup and zero API key. A reviewer sees the feature work in under a minute. |
| 7 | Zustand for all state | **TanStack Query for server state**; Zustand kept for auth and theme only | Fixes 3.10. Caching, invalidation, retry and loading states stop being hand-written. Zustand is retained where it is genuinely correct: client state. |
| 8 | Reports and chat history return bare arrays | **Every list endpoint paginated**, one envelope | Requirement D3 says "all list APIs", without exception. |

---

## 5. Stack, pinned

**Backend** — Node 20+ · Express 4 · TypeScript (strict) · Drizzle ORM · postgres.js · drizzle-kit · Zod · jsonwebtoken · bcryptjs · helmet · express-rate-limit · pino · Vitest + Supertest
**Frontend** — React 19 · Vite 7 · TypeScript (strict) · React Router 7 · Tailwind 3 · shadcn/ui (Radix) · Recharts · TanStack Query v5 · React Hook Form · Zod · Zustand (auth/theme only) · Vitest + Testing Library
**Shared** — Zod schemas, inferred types, the micronutrient catalog, error codes
**Data** — Supabase Postgres · Cloudinary (images)
**AI** — Google Gemini via `@google/genai`, behind `NutritionVisionProvider`; deterministic mock default
**Tooling** — npm workspaces · ESLint 9 (flat) · Prettier · Vitest

### Supabase connection gotcha — do not lose an hour to this

Supabase exposes three connection modes and they are not interchangeable:

| Mode | Port | Use for | Constraint |
|---|---|---|---|
| Direct | 5432 (`db.<ref>.supabase.co`) | nothing, here | IPv6-only on the free tier; unreliable from many networks |
| **Session pooler** | 5432 (`...pooler.supabase.com`) | **drizzle-kit migrations** | IPv4, supports prepared statements and DDL |
| **Transaction pooler** | 6543 | **the running app** | **Does not support prepared statements** — postgres.js must be created with `prepare: false` or every query fails |

Two URLs, therefore: `DATABASE_URL` (6543, runtime) and `MIGRATION_DATABASE_URL` (5432, drizzle-kit). Both need `ssl: 'require'`. This normalisation lives in `server/src/config/` and is unit-tested — it is the direct analogue of the asyncpg gotcha from v1, and it fails in exactly the same confusing way if got wrong.

---

## 6. Repository layout

```text
Healthify-AI/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── api/                # typed API client, one module per resource
│   │   ├── components/         # ui/ layout/ dashboard/ meals/ reports/ goals/ chat/
│   │   ├── features/           # colocated hooks (TanStack Query) per domain
│   │   ├── pages/
│   │   ├── stores/             # auth, theme  (client state ONLY)
│   │   └── lib/
│   └── vite.config.ts
├── server/                     # Express API
│   ├── src/
│   │   ├── config/             # env parsing (Zod), db connection, logger
│   │   ├── db/
│   │   │   ├── schema/         # Drizzle table definitions
│   │   │   ├── migrations/     # drizzle-kit generated SQL
│   │   │   └── seed.ts
│   │   ├── repositories/       # data access; every method takes userId
│   │   ├── services/           # business rules; no req/res
│   │   ├── controllers/        # parse → call service → respond
│   │   ├── routes/
│   │   ├── middleware/         # auth, validate, errorHandler, requestContext
│   │   ├── ai/                 # provider interface, mock, gemini, prompts
│   │   └── errors/             # AppError hierarchy + codes
│   ├── tests/
│   └── drizzle.config.ts
├── shared/                     # schemas + types used by BOTH sides
│   └── src/                    # entry, goal, report, ai, error, micronutrients
├── docs/
│   ├── IMPLEMENTATION_PLAN.md
│   └── personal_calorie_tracker_implementation_plan.md
├── .env.example
├── docker-compose.yml          # local Postgres alternative to Supabase
├── package.json                # npm workspaces root
└── README.md
```

**Layering, non-negotiable.** Route → Controller → Service → Repository → DB. Controllers parse and respond; they never touch a repository or hold a business rule. Services never see `req`/`res`. Repositories hold no business rules. The AI provider is reached only through `aiService`. This directly answers the "Modularity" grading criterion and fixes 3.11.

---

## 7. Data model, final

Postgres. UUID primary keys via `gen_random_uuid()`. All timestamps `timestamptz`.

### `users`
| column | type | notes |
|---|---|---|
| `id` | `uuid` PK | `gen_random_uuid()` |
| `name` | `text NOT NULL` | 1–100 chars |
| `email` | `citext UNIQUE NOT NULL` | case-insensitive; falls back to a unique index on `lower(email)` if `citext` is unavailable |
| `password_hash` | `text NOT NULL` | bcrypt |
| `created_at` / `updated_at` | `timestamptz NOT NULL` | |

### `health_goals`
| column | type | notes |
|---|---|---|
| `id` | `uuid` PK | |
| `user_id` | `uuid FK → users ON DELETE CASCADE` | |
| `daily_calories` | `numeric(7,2) NOT NULL` | `> 0` |
| `protein_g` / `carbs_g` / `fat_g` | `numeric(7,2) NOT NULL` | `>= 0` |
| `target_weight_kg` | `numeric(6,2) NULL` | `> 0` when present |
| `start_date` | `date NOT NULL` | |
| `end_date` | `date NULL` | `NULL` = open-ended |
| `created_at` / `updated_at` | `timestamptz` | |

Goals are **date-ranged**, not one-per-user — the existing app already supports this and it is the more honest model (targets change). Resolution rule: for a given date, the goal with the latest `start_date` where `start_date <= date` and (`end_date IS NULL` or `end_date >= date`). This is a shared helper, not repeated per query, and it fixes 3.3.

**Constraint:** `EXCLUDE` on overlapping `[start_date, end_date]` ranges per user, so two goals can never both be active on one day.

### `food_entries`
| column | type | notes |
|---|---|---|
| `id` | `uuid` PK | |
| `user_id` | `uuid FK → users ON DELETE CASCADE` | |
| `food_name` | `text NOT NULL` | 1–200 chars |
| `meal_type` | `meal_type` enum | `BREAKFAST \| LUNCH \| DINNER \| SNACK` |
| `quantity` | `numeric(8,2) NOT NULL` | `> 0` |
| `unit` | `text NOT NULL` | ≤ 32 chars (`g`, `plate`, `cup`, …) |
| `calories` | `numeric(8,2) NOT NULL` | `>= 0` |
| `protein_g` / `carbs_g` / `fat_g` | `numeric(8,2) NOT NULL DEFAULT 0` | `>= 0` |
| `micronutrients` | `jsonb NOT NULL DEFAULT '{}'` | canonical keys only |
| `consumed_at` | `timestamptz NOT NULL` | |
| `source` | `entry_source` enum | `MANUAL \| AI_IMAGE \| CHAT` |
| `ai_confidence` | `numeric(3,2) NULL` | 0.00–1.00; set only when `source != MANUAL` |
| `image_id` | `uuid FK → image_uploads ON DELETE SET NULL` | |
| `created_at` / `updated_at` | `timestamptz` | |

### `image_uploads`
`id` · `user_id` · `cloudinary_public_id` · `url` · `extraction` (jsonb) · `confidence` · `created_at`.
`cloudinary_public_id` is stored so images can actually be deleted — the current schema stores only the URL, which leaks storage forever.

### `chat_messages`
`id` · `user_id` · `role` (`USER | ASSISTANT`) enum · `content` · `metadata` (jsonb, tool calls) · `created_at`.

### Indexes
```sql
CREATE INDEX ix_food_entries_user_consumed      ON food_entries (user_id, consumed_at DESC);
CREATE INDEX ix_food_entries_user_meal_consumed ON food_entries (user_id, meal_type, consumed_at DESC);
CREATE INDEX ix_health_goals_user_start         ON health_goals (user_id, start_date DESC);
CREATE INDEX ix_chat_messages_user_created      ON chat_messages (user_id, created_at DESC);
```

**Check constraints are declared in the migration**, not only in Zod: `calories >= 0`, `quantity > 0`, macros `>= 0`, `ai_confidence BETWEEN 0 AND 1`, `daily_calories > 0`, `end_date IS NULL OR end_date >= start_date`. Validation lives in two layers deliberately — Zod produces a good error message, the database guarantees the invariant even if a bug bypasses the service layer.

### Canonical micronutrient catalog (`shared/src/micronutrients.ts`)
```
vitamin_a_mcg  vitamin_c_mg  vitamin_d_mcg  calcium_mg  iron_mg  potassium_mg
sodium_mg      magnesium_mg  zinc_mg        fiber_g     sugar_g  cholesterol_mg
```
Each key carries a display label and a unit, consumed by the entry form, the AI prompt, and the micros report. Unknown keys → `VALIDATION_ERROR`. Values must be `>= 0`.

---

## 8. API contract, final

Base path `/api/v1` (currently `/api`, versioned as part of Phase 2). Every user-scoped query derives `userId` from the verified JWT; a client-supplied user id is never read.

```http
GET    /health

POST   /auth/register
POST   /auth/login
GET    /auth/me

POST   /food-entries
GET    /food-entries?from&to&meal_type&page&page_size&sort
GET    /food-entries/:id
PATCH  /food-entries/:id
DELETE /food-entries/:id            → 204

GET    /goals?page&page_size         # history, paginated
GET    /goals/active?date            # resolved goal for a date, or 404 GOAL_NOT_SET
POST   /goals
PATCH  /goals/:id
DELETE /goals/:id                    → 204

GET    /reports/summary?date&tz      # dashboard, one request
GET    /reports/calories?from&to&tz
GET    /reports/macros?from&to&tz&group_by=day|total
GET    /reports/micros?from&to&tz
GET    /reports/goals?from&to&tz

POST   /ai/extract-nutrition         # multipart/form-data, field: image
POST   /ai/chat                      # SSE stream
GET    /ai/chat/history?page&page_size
```

**Listing rules:** `page >= 1`, `1 <= page_size <= 100` (default 20), `from <= to`, ISO-8601 dates. Default sort `consumed_at DESC, id DESC` — the id tiebreak makes pagination stable, which the current implementation does not guarantee.

**Paginated envelope — one shape, every list endpoint:**
```json
{ "items": [], "page": 1, "page_size": 20, "total": 73, "total_pages": 4 }
```

**`GET /reports/summary`** — the single dashboard request:
```json
{
  "date": "2026-08-15",
  "goal": { "daily_calories": 2400, "protein_g": 150, "carbs_g": 250, "fat_g": 70 },
  "consumed": { "calories": 1780, "protein_g": 96, "carbs_g": 210, "fat_g": 52 },
  "remaining_calories": 620,
  "progress": { "calories": 0.74, "protein_g": 0.64, "carbs_g": 0.84, "fat_g": 0.74 },
  "meals_today": [],
  "has_goal": true
}
```
`goal` is `null` and `has_goal` is `false` for a new user — the dashboard renders its empty state from a successful response, never from a failed request.

**`POST /ai/extract-nutrition`** — returns a **draft only**, never persists an entry:
```json
{
  "food_name": "Grilled chicken with rice",
  "quantity": 1, "unit": "plate",
  "calories": 620, "protein_g": 48, "carbs_g": 65, "fat_g": 17,
  "micronutrients": { "sodium_mg": 340, "iron_mg": 2.5 },
  "confidence": 0.76,
  "extraction_type": "ESTIMATE",
  "notes": "Portion size estimated from plate proportions.",
  "image_id": "…"
}
```

---

## 9. Error contract

Every non-2xx response, without exception:
```json
{ "error": { "code": "INVALID_DATE_RANGE", "message": "Start date must be before end date", "details": null } }
```
plus an `X-Request-Id` header on every response, echoed into every log line for that request.

| code | HTTP | raised when |
|---|---|---|
| `VALIDATION_ERROR` | 422 | body/query/params fail Zod (`details` carries field errors) |
| `INVALID_DATE_RANGE` | 400 | `from > to` |
| `INVALID_PAGINATION` | 400 | `page < 1`, non-numeric, or `page_size` out of range |
| `ENTRY_NOT_FOUND` | 404 | entry missing **or owned by another user** (deliberately indistinguishable) |
| `GOAL_NOT_FOUND` | 404 | goal id missing or not owned |
| `GOAL_NOT_SET` | 404 | no active goal for the requested date |
| `GOAL_OVERLAP` | 409 | new goal range overlaps an existing one |
| `INVALID_IMAGE_TYPE` | 415 | unsupported or undecodable image |
| `IMAGE_TOO_LARGE` | 413 | over `AI_MAX_IMAGE_MB` |
| `AI_EXTRACTION_FAILED` | 502 | provider error, timeout, or output failing schema validation |
| `AI_UNAVAILABLE` | 503 | provider not configured |
| `UNAUTHORIZED` | 401 | missing or invalid token |
| `FORBIDDEN` | 403 | authenticated but not permitted |
| `EMAIL_ALREADY_REGISTERED` | 409 | register with an existing email |
| `RATE_LIMITED` | 429 | rate limiter tripped |
| `INTERNAL_ERROR` | 500 | anything unhandled — logged with stack + request id; the message never leaks internals |

Implemented as one Express error middleware over an `AppError` hierarchy in `server/src/errors/`. Zod errors and 404-route misses are both remapped into the envelope so nothing escapes in Express's default HTML shape. Codes live in `shared/` so the client can branch on them without string-matching prose. This fixes 3.7 and 3.8.

**Cross-user access returns 404, not 403.** A 403 confirms the row exists and leaks the id space. Worth one line in the README.

---

## 10. Phases

Each phase ends in a **runnable, demoable state** and one clean commit. Estimates are working-time guesses for calibration, not commitments.

### Phase 0 — Restructure & foundation · ~4h
- Restructure to `client/` + `server/` + `shared/` under npm workspaces; one `npm install` at root
- Settle the project name (§3.15) across `package.json`, README and UI
- TypeScript strict everywhere; shared `tsconfig.base.json`; ESLint 9 flat config + Prettier for all three workspaces
- `server/src/config/env.ts` — **Zod-validated environment**, parsed once at boot, process exits with a readable message if anything required is missing or malformed. No `process.env.X!` anywhere else in the codebase.
- Both Supabase URLs normalised and unit-tested (§5); `pool_pre_ping` equivalent and `prepare: false` on the transaction pooler
- `pino` structured logging + `requestContext` middleware assigning an `X-Request-Id`, propagated via `AsyncLocalStorage`
- `AppError` hierarchy, error codes in `shared/`, one error middleware, 404 handler
- `GET /api/v1/health` → always 200, reporting `{status, database}` so the UI can distinguish "API down" from "DB down"
- **`.env.example`, fully documented, zero secrets** (fixes 3.13) · `docker-compose.yml` for a local Postgres alternative
- Vitest configured and running (one trivial test) in both `client` and `server`
- **Client foundation:** TanStack Query provider, one typed API client that owns the base URL, auth header and error envelope, and a `useApiError` hook mapping `details` back onto form fields

**Done when:** `npm install && npm run dev` at the root starts both apps · `/api/v1/health` reports database status · lint, typecheck and test are green in all three workspaces · a reviewer can go from clone to running app using only the README.

**Completed 2026-08-15.** Verified against a Docker Postgres: health returned
`{"status":"ok","database":"ok"}`; a 404 returned the envelope with code
`NOT_FOUND`; malformed JSON returned `VALIDATION_ERROR` rather than a 500; a
caller-supplied `X-Request-Id` was echoed and appeared on every log line for
that request, including the Postgres connection line emitted by code that knows
nothing about HTTP. `npm run check` green (37 tests), `npm run build` produces
both bundles. Enabling `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`
surfaced **17 latent bugs** in the existing code, all fixed — see
`DECISIONS_FOR_REVIEW.md` §2.

> **Sequencing rule, from here on.** The backend swaps MongoDB for Postgres in Phase 1, which changes every response shape. So each phase below ships **its own client slice** alongside its backend work, migrating those calls off the Zustand stores and onto TanStack Query as it goes. The app therefore stays runnable at every phase boundary, and no client call is rewritten twice. Phase 7 is left as pure frontend quality work.

### Phase 1 — Postgres schema & migrations · ~4h
- Drizzle schema for all five tables, both enums, all indexes, all check constraints, the goal-overlap exclusion constraint
- First drizzle-kit migration; verify it applies to an empty database and that `drizzle-kit` reports no drift afterwards
- `shared/src/micronutrients.ts` catalog + `validateMicronutrients()`
- `server/src/db/seed.ts` — demo user, two overlapping-free goals, **14 days** of entries across all four meal types with realistic micronutrients; deterministic (fixed seed, dates relative to today)

**Done when:** fresh database → migrate → seed produces a complete dataset · data survives a restart · the overlap constraint provably rejects a conflicting goal · catalog validation unit tests pass (good keys, unknown keys, negative values).

**Completed 2026-08-15.** Five tables, three enums, five query indexes, nineteen
check constraints, and the `EXCLUDE USING gist` goal-overlap constraint, applied
via two migrations and verified by dropping the database and rebuilding it from
empty. 30 integration tests run against a real Postgres, each in a
rolled-back transaction, and each asserts the violated constraint **by name** so
a test cannot pass because some unrelated error was thrown.

Two bugs found and fixed during the phase:
- Interpolating `MAX_CALORIES_PER_ENTRY` into a Drizzle `sql` template emitted a
  bind placeholder — the migration contained `calories <= $1` and would have
  produced a broken constraint. Only visible by reading the generated SQL.
- The first draft required a confidence score on every non-`MANUAL` entry, which
  would have rejected chat-logged meals. Only the `MANUAL ⇒ NULL` direction is a
  real invariant.

Also added `lib/timezone.ts` (12 tests, including DST transitions) for building
instants from wall-clock times, which the seed needs; the seed test asserts the
data spans exactly **14** local days, which is the standing guard against the
UTC-bucketing defect §3.1.

### Phase 2 — Data access, entries API, hardening · ~7h
- `repositories/` — every method takes `userId` as a required parameter, enforced by the signature so an unscoped query cannot be written by accident
- `services/` — validation, ownership checks, business rules; no `req`/`res`
- Controllers become thin: parse → call service → respond (fixes 3.11)
- `validate` middleware driven by **shared Zod schemas**; explicit allow-lists on create and update (fixes 3.4, 3.5)
- Pagination parsed through a shared schema with proper coercion and 400s (fixes 3.6); `total` from a `COUNT` over the same filtered query; stable sort with the id tiebreak
- Route base path moves to `/api/v1`

**Tests:** create; reject negative calories, negative quantity, unknown meal type, `from > to`, `page_size=500`, `page=abc`; date-filter boundaries; meal-type filter; pagination math on a known fixture set; PATCH partial update; DELETE then 404; **a client-supplied `userId` or `source` in the body is ignored**.

**Client slice:** `useEntries` / `useCreateEntry` / `useUpdateEntry` / `useDeleteEntry` on TanStack Query; `entryStore` deleted; `MealsPage` and `MealTimeline` repointed; filters moved into the URL query string.

**Done when:** every entries endpoint runs on Postgres through the layered stack · no controller touches a repository · the mass-assignment tests pass · **the meals screen works end to end against Postgres**.

### Phase 3 — Goals & auth API · ~3h
- Goals on Postgres with date-range resolution as one shared helper (fixes 3.3)
- `GET /goals` paginated (D3) · `GET /goals/active?date` · POST/PATCH/DELETE with overlap detection → `GOAL_OVERLAP`
- Auth on Postgres: register, login, me. Hardening — bcrypt cost reviewed, JWT expiry configurable, login rate-limited, `password_hash` never serialised
- **Client slice:** `useActiveGoal` / `useGoals` / goal mutations; `goalStore` deleted; `authStore` repointed at the new auth endpoints (it stays Zustand — it is genuine client state)

**Done when:** goals persist and reload · overlapping ranges are rejected with a clear message · invalid values are rejected client-side *and* server-side, verified by a test that bypasses the form · **login, signup and the goals screen work against Postgres**.

### Phase 4 — Reports, rewritten · ~6h
The correctness-critical phase. All aggregation in SQL, no JavaScript loops over rows.
- `date_trunc('day', consumed_at AT TIME ZONE $tz)` for every bucket, `tz` from the query param (fixes 3.1)
- Gap-filling via `generate_series` in SQL, so a day with no entries is a real zero rather than a missing key
- `/reports/micros` sums each catalog key from JSONB and divides by the **actual** range length (fixes 3.2)
- `/reports/goals` resolves the applicable goal **per day** (fixes 3.3); handles the divide-by-zero case
- `/reports/summary` for the dashboard in one request
- Report list endpoints paginated where they are lists (D3)

**Tests:** weekly aggregation including gap-filling; **an explicit regression test for 3.1 — entries logged at 23:30 IST land on the correct local day**; macro aggregation; micro summation with mixed and missing keys; daily average across a 30-day range; goal comparison percentages including divide-by-zero.

**Client slice:** `useSummary` / `useCalorieTrend` / `useMacroBreakdown` / `useMicroSummary` / `useGoalVsActual`; `DashboardPage` and `ReportsPage` repointed; the browser's resolved IANA timezone sent as `tz` on every report request.

**Done when:** all four required visualisations render from backend data · reports are correct in a non-UTC timezone · charts are honest about sparse data (fewer than 2 days → a message, not a misleading one-point chart) · **the dashboard and reports screens work end to end**.

### Phase 5 — AI image extraction on Gemini · ~6h
```ts
interface NutritionVisionProvider {
  extractNutrition(image: Buffer, mediaType: string): Promise<NutritionExtraction>;
}
```
- `mock.ts` — deterministic output keyed by an image hash; returns one plausible label result and one plausible plate result. **Default when no key is present**, which makes the whole flow testable and demoable offline (fixes 3.14).
- `gemini.ts` — `@google/genai`, model from `AI_MODEL`, image part + prompt, **structured output validated through a Zod schema** so malformed model JSON can never reach the frontend. Timeout, one retry on transient failure, everything else → `AI_EXTRACTION_FAILED`.
- `prompts.ts` — one prompt instructing: read printed values verbatim for a nutrition label (`extraction_type: LABEL`, high confidence); estimate for a plate (`extraction_type: ESTIMATE`, calibrated confidence); use only canonical micronutrient keys; omit unknown values rather than inventing them.
- `getProvider()` selects on `AI_PROVIDER` (`mock | gemini`). Ollama and its LangChain dependencies are removed.
- **Validation before the model is ever called:** content-type allow-list (`image/jpeg`, `image/png`, `image/webp`), size cap `AI_MAX_IMAGE_MB` (default 5), magic-byte decode to prove it is a real image, downscale to a 1568px max edge.
- **Validation after:** negative values, absurd values (> 5000 kcal/entry), unknown micronutrient keys, out-of-range confidence → `AI_EXTRACTION_FAILED` with a user-actionable message.
- Cloudinary upload retained; `cloudinary_public_id` persisted so images are deletable. If Cloudinary is unconfigured, extraction still works — the image simply is not stored.
- Frontend: prefill every field of the shared meal form, all editable; a persistent, unmissable banner — **"AI-estimated nutrition — review before saving"** with a confidence chip, and a distinct softer banner for label reads.

**Critical rule, enforced structurally:** the extraction route has no repository dependency for `food_entries` at all. It *cannot* create an entry. That is better than a comment saying it does not.

**Tests:** rejects oversized, wrong-type, corrupt and empty images; rejects negative and out-of-range model output; mock returns a schema-valid draft; **the endpoint never writes a food entry, asserted by row count**; an AI failure leaves manual entry fully functional.

**Done when:** upload → structured draft → prefilled editable form → explicit save · nothing persists without confirmation · uncertainty is communicated differently for labels and plates · **the entire flow works with `AI_PROVIDER=mock` and no API key**.

### Phase 6 — Chat assistant on Gemini · ~6h
**Principle, enforced:** chat tools are thin adapters that call the same services as the REST layer. If a tool contains a business rule, it is a bug.

- Port the LangGraph agent from Ollama to Gemini, or replace it with a manual tool-calling loop — decided at the start of the phase against the current `@google/genai` tool-calling surface. Either way the tool bodies call services, tool inputs are validated with the **same shared Zod schemas** as the REST endpoints, and the dispatcher is unit-testable without the SDK.
- Iteration cap (6). Invalid tool input returns a correctable error to the model rather than throwing.
- Tools: `create_food_entry` · `list_food_entries` · `get_active_goal` · `update_goal` · `get_weekly_summary` · `delete_food_entry`
- SSE streaming retained; `GET /ai/chat/history` paginated (D3)
- **Client slice:** `chatStore` deleted; history moves to TanStack Query while the in-flight stream stays local component state (a stream is not cacheable server state). Chat-created entries carry `source = CHAT`, and logging a meal in chat invalidates the same query keys as the form — so the dashboard updates live.

**Tests:** dispatcher maps each tool to the right service with the right user scope; unknown tool name handled; invalid tool input returns a correctable error; iteration cap terminates; chat entries carry `source=CHAT`.

### Phase 7 — Frontend quality pass · ~6h
By now every screen already runs on TanStack Query against the new API, and all three server-state stores are gone (fixes 3.10). This phase is the quality work that is cheapest to do once, at the end, across the whole client.
- **Decompose every component over ~200 lines** (fixes 3.9): `GoalForm` 888 → a form shell plus field groups and a `useGoalForm` hook; same treatment for `FoodEntryForm` (489), `ImageUpload` (415), `ChatPanel` (366)
- Deliberate empty, loading (skeleton) and error states audited on every screen
- 401 from any request → clear auth, redirect once, no redirect loops
- Responsive check at 375/768/1280 · form labels and `aria-*` · keyboard-only navigation of the primary flow · contrast
- Frontend test suite (Vitest + RTL) written here, against the now-stable components

### Phase 8 — Test suite & quality pass · ~7h
- **Backend:** every service method and every route covered at least once; report aggregation and validation covered thoroughly. Integration tests run against a **real Postgres** (a separate test database), each test in a transaction rolled back afterwards — no mocked ORM, no SQLite-vs-Postgres behaviour gap. The AI provider is the one thing stubbed.
- **Required security tests:** user A cannot read, update or delete user B's entry or goal — all four verbs, asserting **404** rather than 403 — plus a test that a forged user id in a request body is ignored.
- **E2E happy path** as one integration test: register → set goal → add breakfast → assert `/reports/summary` moved → assert `/reports/calories` reflects it.
- **Coverage sweep:** find and close the gaps each phase left behind; coverage reported, not gamed.
- **Quality pass:** dead code, oversized functions, naming, and every error message read aloud for whether it actually helps the person reading it.

*(Frontend component tests and the accessibility pass are done in Phase 7, against the components at their final shape.)*

### Phase 9 — Documentation · ~3h · **submission gate**
README covering: overview · architecture diagram · stack · **setup that actually works from a clean clone** (Supabase and Docker paths) · env var table · migrations · running both apps · running tests · **AI provider setup including the mock** · assumptions · trade-offs · known limitations · bonus features implemented · design decisions, including the eight deviations in §4 and the reasoning behind the 404-not-403 choice.

> 🚩 **Checkpoint.** The project is submittable here. Phase 10 is upside. If time runs short, stop here and stop cleanly.

### Phase 10 — Deployment · ~3h *(optional)*
Backend → Render or Railway, `DATABASE_URL` → Supabase, migrations on release. Frontend → Vercel. `CORS_ORIGINS` updated. Secrets in dashboards, never in code. README gets live URLs and demo credentials.
⚠️ Requires a git remote — revisit the no-push decision (§11, item 2).

---

## 11. Open items & risks

| # | Item | Impact | Resolution |
|---|---|---|---|
| 1 | **Supabase connection strings needed** | Blocks the end of Phase 0 and all of Phase 1 | Create a free project at supabase.com; copy both the transaction-pooler (6543) and session-pooler (5432) URIs from Project Settings → Database. `docker-compose.yml` is an interim substitute for everything except Supabase-specific behaviour. |
| 2 | **Local-only git vs deployment** | Blocks Phase 10 only | Render needs a remote; Vercel and Railway CLIs can deploy a local folder. Decide at Phase 10. |
| 3 | **`GEMINI_API_KEY` absent** | Real extraction unproven until provided | The mock keeps Phases 5–6 fully functional and tested. Flip one env var when a key exists. The README states which mode a reviewer is seeing. |
| 4 | **Cloudinary credentials absent** | Images are not persisted | Extraction degrades gracefully: the AI flow works, only storage is skipped. Verified by a test with the vars unset. |
| 5 | `@google/genai` surface — tool calling, structured output, image parts | Small risk in Phases 5–6 | Verified against Google's current docs at the start of Phase 5 rather than assumed now. Fallback: JSON mode plus explicit Zod validation, which is the same guarantee. |
| 6 | `citext` availability on Supabase | Minor | Fall back to a unique index on `lower(email)`; decided in Phase 1. |
| 7 | Migrating existing MongoDB data | None | There is no production data. Postgres starts empty and is populated by the seed. |
| 8 | Supabase free-tier project pausing after 7 days idle | First request after a pause fails | Mention in README limitations; not an issue during active development. |

---

## 12. Cross-cutting standards

**Comments** — only for non-obvious business logic, architectural decisions, complex SQL aggregation, and AI output handling. Never restating the code.

**Commits** — one clean commit per phase, local only, authored to match the existing repo history. Never pushed.

**Definition of "phase complete"** — acceptance criteria met, that phase's tests green, lint + typecheck + test clean across all three workspaces, and the app demoable end to end without a console error.

---

## 13. Progress tracker

- [x] **Phase 0** — Restructure & foundation *(complete — verified end to end against Docker Postgres; 37 tests, full gate green)*
- [x] **Phase 1** — Postgres schema & migrations *(complete — 30 integration tests against a real Postgres)*
- [x] **Phase 2** — Postgres cutover: data layer, entries, goals, auth, reports *(complete)*
- [x] **Phase 3** — Goals API *(absorbed into Phase 2 — the cutover had to be atomic, and it carried the goal and auth hardening with it; see §13.1)*
- [x] **Phase 4** — Reports, rewritten *(complete — 31 report integration tests, and the client half of the timezone bug fixed; see §13.1)*
- [x] **Phase 5** — AI image extraction on Gemini *(complete — mock provider is the default; 68 new tests; see §13.2)*
- [x] **Phase 6** — Chat assistant on Gemini *(complete — hand-written tool loop, offline mock default, 26 tests; see §13.3)*
- [x] **Phase 7** — Frontend quality pass *(complete — chart design system, 401 handling, decomposition, a11y sweep; client tests 24 → 89; see §13.4)*
- [x] **Phase 8** — Test suite & quality sweep *(complete — coverage measured across both suites at 88%, four real defects found; see §13.5)*
- [ ] **Phase 9** — Documentation ← **submission gate**
- [ ] **Phase 10** — Deployment *(optional)*

**Rough totals:** ~52h to the Phase 9 submission gate.

**Invariant:** the app is runnable and demoable at every phase boundary. Phases 2–6 each ship their own client slice, so the frontend never spends a phase broken.

### Bug-fix traceability

| Defect (§3) | Fixed in |
|---|---|
| 3.1 UTC day bucketing | Phase 2 (SQL) + Phase 4 (the same fault in the chart labels) |
| 3.2 hardcoded 7-day average | Phase 2, regression-tested in Phase 4 |
| 3.3 goal not resolved per day | Phase 2 (SQL) + Phase 4 (the flat target line) |
| 3.4 mass assignment | Phase 2 |
| 3.5 `filter: any` | Phase 2 |
| 3.6 unguarded `parseInt` | Phase 2 |
| 3.7 two error shapes | Phase 0 |
| 3.8 unstructured logging | Phase 0 |
| 3.9 monolithic components | Phase 7 |
| 3.10 server state in Zustand | Phase 7 |
| 3.11 logic in controllers | Phase 2 |
| 3.12 no tests | Every phase, swept in Phase 8 |
| 3.13 no `.env.example` | Phase 0 |
| 3.14 Ollama setup burden | Phase 5 — the mock provider is the default, so no key and no download |
| 3.15 inconsistent naming | Phase 0 |

### 13.1 What actually happened in Phases 3 and 4

Recorded because the plan and the work diverged, and the divergence is worth
being explicit about rather than quietly ticking boxes.

**Phase 3 was absorbed by Phase 2.** The cutover to Postgres had to be atomic —
`reportService` reads entries *and* goals together, so splitting it would have
left the reports screen broken at a phase boundary, which the plan's own
"runnable at every boundary" rule forbids. Everything Phase 3 listed shipped in
Phase 2: date-range goal resolution as one shared helper, `GOAL_OVERLAP`
detection (pushed into the database as an `EXCLUDE` constraint, so no code path
can produce an ambiguous day), paginated `GET /goals`, `GET /goals/active?date`,
bcrypt cost 12, configurable JWT expiry, a rate-limited login, and
`passwordHash` absent from every response. Phase 3 is marked done because its
acceptance criteria are met, not because it was skipped.

**Phase 4's backend was also already correct** — the report queries were written
against `AT TIME ZONE` with `generate_series` gap-filling during the cutover
rather than ported and then rewritten. What Phase 4 actually delivered was the
half nobody had looked at yet:

1. **The timezone bug had a second home in the client.** The server buckets days
   in the user's zone and returns them as bare `YYYY-MM-DD`. Every chart then
   called `new Date(d.date).toLocaleDateString(...)`, which parses a date-only
   string as **UTC midnight** and renders it in the browser's zone — so in any
   zone west of UTC every axis label sat one day earlier than the bar it
   belonged to. Defect 3.1, reintroduced two layers above the fix. Now handled
   by `client/src/lib/reportDates.ts`, which converts nothing.

2. **The calorie target was drawn as a flat line at the *currently active*
   goal**, while the API already returns the target that applied on each
   specific day. A range spanning a goal change was charted against a target
   that did not exist for part of it — defect 3.3 surviving in the chart layer.
   The target is now a stepped series read from the data.

3. **`GoalComparison.daily` was fetched and never rendered.** The per-day
   actual-vs-target series — one of the four required visualisations — was
   discarded, and the Goals tab showed a duplicate of the Overview card.

4. **The report endpoints had no tests at all.** 31 were added, every assertion
   a hand-computed expected value.

**Consequence for the remaining phases:** Phase 8 ("test suite & quality sweep")
loses its report-testing scope, and Phase 7's chart work is partly done.

### 13.2 What Phase 5 found

Phase 5 landed as planned — provider interface, mock default, Gemini with
validated structured output, four-step image validation, Cloudinary optional,
review-before-saving UI, and the extraction route with no food-entry repository
in scope. Three things came up that the plan did not anticipate.

**A cross-user hole in `imageId`, found by a test rather than by inspection.**
`imageId` is one of the few client-settable fields that references another row,
and neither create nor update checked who owned it. Any user could point an
entry at a stranger's upload and read their extraction and stored photo URL
through it. Both paths now resolve the image against the caller before writing,
and report an unknown or foreign id as a validation failure on the field — not a
403, for the same reason a foreign entry returns 404.

**Provenance is now derived rather than defaulted.** Saving an AI draft used to
record it as `MANUAL`, which made the dashboard's "AI-logged entries" counter
meaningless. Because the image's ownership is now verified, `source` and
`aiConfidence` can be derived from the image row itself — so a client can
neither forge an AI badge nor launder an AI-extracted entry into looking
hand-typed.

**`sharp` shipped with a high-severity advisory.** 0.34.x inherits four libvips
CVEs; caught by `npm audit` before any code was written against it, and pinned
to ^0.35.3. `multer` went to 2.x at the same time, clearing the last deprecated
dependency. `npm audit` is back to 4 moderate, all dev-only `esbuild` via
`drizzle-kit`.

### 13.3 What Phase 6 found

**The framework question resolved to "no framework."** The plan left it open
whether to port LangGraph to Gemini or write the loop by hand. LangChain was
already removed in Phase 2, and the graph was a hundred lines of indirection
around five: ask, check for tool calls, run them, feed the results back, repeat.
It is hand-written, and the iteration cap, the termination condition and the
error handling are consequently visible in one file and testable.

**A bug that would have shipped a silent stream.** The SSE route tracked client
disconnects with `req.on("close")`. On a request whose body has already been
parsed, that fires immediately — the request *stream* is finished — so the
handler marked the client as gone before writing the first event and suppressed
every one of them. The turn ran, the tools executed, the transcript persisted,
and the browser received nothing. Found because the route test asserted on the
events rather than only on the status code; fixed by listening on `res` instead.

**Testing SSE needed a real socket.** Supertest has no parser for
`text/event-stream` and silently discards the body, so `response.text` came back
empty and the first attempt looked like a test bug rather than the route bug it
was masking. The chat suite listens on an ephemeral port and reads the stream
with `fetch`, which is also the more faithful test — asserting on a streaming
protocol through a buffering client proves less than it appears to.

**The mock is a real assistant.** It reads the message with keyword rules and
calls the actual tools through the actual dispatcher, so the tool layer,
validation, ownership scoping and persistence are exercised identically to the
Gemini path. A canned-response stub would have left all of that untested and
made the demo dishonest.

One judgement call worth recording: an **unknown top-level key** in a model's
reply is logged and dropped, not fatal. Fields are mapped by an explicit
allow-list so a volunteered key cannot affect the result, and failing a user's
upload over one would be brittle — models add fields. Unknown *micronutrient*
keys are still rejected outright, because those carry values that would
otherwise be lost or split a report row in two. A test asserted the harsher
behaviour first and was changed deliberately, not to make it pass.

### 13.4 What Phase 7 found

Three of the four components the plan named as needing decomposition had already
been broken up in the phases that touched them — `GoalForm` 888 → 229,
`ImageUpload` 415 → 125, `ChatPanel` 366 → 192. Only `FoodEntryForm` was still
oversized at 462 lines; it is now a 110-line dialog over `useFoodEntryForm`,
`FoodSearchStep` and `FoodEntryFields`, and the hook is what made nine tests of
the AI-draft rules possible without rendering a Radix portal.

**The charts had a colour-encoding problem, not a styling problem.** `#3b82f6`
appeared in three files meaning "protein" and was written down in none of them,
so the dashboard and the reports page could disagree about what a colour meant,
and the dark theme rendered a palette picked for white paper. There is now one
palette in CSS custom properties, defined for both themes, resolving through
`var()` inside the SVG — so a theme switch re-colours every chart with no
re-render and no JavaScript that knows a theme exists.

**Goal-vs-actual was unreadable and nobody had said so.** It plotted 2400 kcal
and 70 g of fat on one shared axis, where fat occupied about three percent of
the width. Verified against the seed: the averages are 1461 kcal and 51 g of
fat, so three of the four rows were effectively invisible. It is now normalised
to percent of target, which puts every measure on the same axis and the same
meaning, with the raw figures listed beneath.

**Chart accessibility was the interesting part.** An `aria-label` on a chart
announces that a picture of data exists — it is alt text reading "image". Every
chart now renders its own figures as a visually-hidden `<table>` with a caption,
column headers and row headers, and marks the plot `aria-hidden`. That also
turned out to be the right testing surface: jsdom gives every element a zero
size, so `ResponsiveContainer` renders nothing, but the table carries exactly
the numbers the plot is drawn from.

**A 401 did nothing at all.** `ApiError.isUnauthorized` existed and no code read
it, so an expired token left every screen showing an error with a dead session
behind it. The fix had to clear the *query cache* as well as the auth store —
without that the next person to sign in on a shared browser sees the previous
user's meals for the moment before the refetch lands, which is a data leak
rather than a rendering glitch. It also has to fire once: a screen opens four or
five queries at a time, so five simultaneous 401s would otherwise race five
redirects. Six tests cover it, including the case that must *not* fire — a 401
from the login form is a wrong password, not an expiry.

**Two smaller things the build surfaced.** The bundle was one 1.1 MB chunk, so
every deploy invalidated React and recharts along with the app code; it is now
split by library, with the reports route lazily loaded. And the header still
said "NutriTrack", which the project renamed in Phase 0 — the last place it
survived.

### 13.5 What Phase 8 found

The security work the phase called for was already done — cross-user 404s on
every verb for both resources, and the forged-`userId` test — delivered in
Phase 2 and extended in Phase 5. What was missing was the E2E journey, which
now exists, and a coverage number that meant anything.

**Measuring coverage needed both suites in one report.** Either alone lies in
the opposite direction: the unit config points `DATABASE_URL` at a closed port,
so everything behind a query reads as dead, while the integration config has a
real database, so every branch that only fires *without* one reads as dead
instead. `npm run coverage` runs both. The first honest number was 78%; it is
now 88% of statements and 82% of branches, with the remainder documented in the
README rather than excluded to flatter the figure.

Four real problems came out of it.

**The error handler was 42% covered.** Every failure in the application ends
there and it is the only place a non-2xx body is built, so a bug in it is a bug
in every error a user ever sees — and the branches that mattered most were the
untested ones: a thrown non-`Error`, a malformed JSON body, the production
message replacement, the already-sent-headers case. Thirteen tests now cover it.
Writing them reproduced the Phase 0 dual-module hazard: reloading the module to
flip `isProduction` created a second `AppError` class, `instanceof` returned
false, and a deliberate 409 came back as a 500. The test's fault, not the
application's — production loads one graph — but the same shape as the Zod bug,
and worth recording twice.

**A comment claimed a test that did not exist.** `routes/auth.ts` said the login
rate limiter was "covered by a dedicated test that enables it explicitly". There
was no such test, and `skip: () => isTest` meant the limiter had never run in
any suite — an untested security control is an assumption, not a control. It now
has one, which loads the app with `isTest` forced false.

**Writing that test surfaced a genuine deployment defect.** `express-rate-limit`
warned that `trust proxy` was false. Behind a reverse proxy — which is every
option in Phase 10 — `req.ip` is then the *proxy's* address for every request,
so the limiter buckets all users together and twenty bad passwords from one
attacker lock out everybody. Turning it on unconditionally is worse: any client
could set `X-Forwarded-For` and hand itself a fresh budget per request. It is
now `TRUST_PROXY`, defaulting to 0, with the trade-off written down in
`.env.example` — an explicit operator decision, because neither default is safe
in the other's deployment.

**Two promises in comments were untested, and one was slightly wrong.** The chat
service says a failed turn "records the failure rather than ending on the user's
unanswered message"; the mock provider never fails, so that entire `catch` block
was unreached. It works — six tests now say so — but it was emitting
`AI_UNAVAILABLE` for *any* failure, including a tool bug or a failed write,
which blames a component that may be fine. It emits `INTERNAL_ERROR` now. The
same applied to `imageStorageService` at 11% coverage: the README's promise that
extraction works with no Cloudinary account had never been checked, and checking
it properly meant asserting that *no upload is attempted*, not merely that the
result is null.

**Dead code removed:** four `AppError` subclasses nobody ever constructed —
`InvalidDateRangeError` and `InvalidPaginationError` superseded by schema
validation, which names the offending field instead of returning one opaque
message; `ForbiddenError` superseded by the decision to answer 404 for another
user's resource; `AiUnavailableError` never thrown at all. Their codes stay in
`ERROR_STATUS`, because removing a code is a breaking change to the API's
contract.

One test was changed rather than the code, and it is worth flagging: the journey
test asserted a goal-progress ratio to five decimal places, and the API rounds
to two. Two decimals is finer than the whole percentages every screen renders,
so the test was demanding precision the API never offered.
