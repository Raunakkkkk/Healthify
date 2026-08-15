# Healthify AI

A personal calorie and nutrition tracker. Log meals, set health goals, visualise
macro and micronutrient trends, extract nutrition from a photo of a plate or a
nutrition label using AI, and do all of it through a conversational assistant.

> **Status:** every feature described below runs today, against Postgres, and
> works with no API key — both AI features default to offline providers. The
> migration from MongoDB and local Ollama models is complete; the phase-by-phase
> record is in [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md).
> See [Current state](#current-state) for what remains, and
> [Data visualisation](#data-visualisation) for how the charts are built.

---

## Features

| Feature | Description |
|---|---|
| **Meal logging** | Food entries grouped by meal type (Breakfast, Lunch, Dinner, Snack) with quantity, calories, macros and micronutrients |
| **Goal setting** | Daily calorie and macro targets with an optional weight goal and date range; the app resolves which goal applies to any given date |
| **Dashboard** | Today's calorie and macro progress against the active goal, where the day's calories came from, and a weekly trend |
| **Reports** | Calorie trend against the target in force on each day, macro breakdown in grams or as a share of energy, micronutrient summary split into targets and limits, and goal-vs-actual both averaged and day by day |
| **AI image extraction** | Upload a nutrition label or a photo of a meal; the extracted values pre-fill the entry form for review before saving |
| **AI chat** | A conversational assistant that can log meals, query intake, update goals and summarise the week |
| **Multi-user** | JWT signup and login; every entry, goal and message is scoped to its owner |

---

## Architecture

```
Browser  (React 19 + Vite)
    │  REST + SSE   (Vite proxies /api to :5000 in development)
    ▼
API      (Express 4 + TypeScript)
    ├── Postgres        via Drizzle ORM — all application data
    ├── Cloudinary      image storage (optional)
    └── Gemini          AI extraction and chat (mock provider by default)
```

The web client holds **no** database credentials and never queries the database.
All data access and business logic live behind the API, which the client reaches
exclusively over HTTP.

### Layout

```
client/    React + Vite web app
server/    Express REST API
shared/    Zod schemas, types and constants compiled into BOTH sides
docs/      Implementation plan and parked decisions
```

`shared/` is the reason the two halves cannot drift: a request schema is
declared once, then validates the request on the server, types the client call,
and drives the form. A mismatch is a compile error rather than a runtime
surprise.

### Layering, inside `server/`

```
route → controller → service → repository → database
```

Controllers parse and respond. Services hold business rules and never see
`req`/`res`. Repositories hold no rules, and every method takes the owning user
id as a required parameter — so an unscoped query cannot be written by accident.

---

## Setup

### Prerequisites

- **Node.js 20+**
- **A Postgres database** — either Docker (below) or a free [Supabase](https://supabase.com) project
- Optional: a [Gemini API key](https://aistudio.google.com/apikey) — the app runs fully without one
- Optional: a [Cloudinary](https://cloudinary.com) account — image extraction works without one, images just aren't stored

### 1. Install

```bash
npm install
```

One command from the repo root installs all three workspaces.

### 2. Configure

```bash
cp .env.example .env
```

The defaults work as-is against the Docker database below. The only value you
must change for production use is `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### 3. Start a database

**Docker** (nothing to sign up for):

```bash
docker compose up -d db
```

**Or Supabase** — copy two connection strings from Project Settings → Database:

```bash
DATABASE_URL=...pooler.supabase.com:6543/postgres            # transaction pooler
MIGRATION_DATABASE_URL=...pooler.supabase.com:5432/postgres  # session pooler
```

> The two ports are not interchangeable. The transaction pooler (6543) cannot
> run prepared statements or DDL. The app detects the port and disables prepared
> statements on its own, but migrations need the session pooler (5432).

### 4. Create the schema and load demo data

```bash
npm run db:migrate
npm run db:seed
```

The seed produces 14 days of meals across all four meal types, two
non-overlapping goals, and a demo account:

```
demo@healthify.app / demo1234
```

It is deterministic — the same 14 days every run — and re-running it replaces
the previous data rather than accumulating more.

### 5. Run

```bash
npm run dev
```

Starts the API on **http://localhost:5000** and the web client on
**http://localhost:5173**. Confirm the API is healthy:

```bash
curl http://localhost:5000/api/v1/health
# {"status":"ok","database":"ok","version":"1.0.0","timestamp":"..."}
```

`"status":"degraded"` with `"database":"error"` means the API is up but cannot
reach Postgres — check `DATABASE_URL` and that the container is running.

---

## Commands

Run from the repo root.

| Command | What it does |
|---|---|
| `npm run dev` | API and web client together, both with hot reload |
| `npm run dev:server` / `npm run dev:client` | Just one of them |
| `npm run build` | Production build of both |
| `npm test` | Unit tests in every workspace — no database needed |
| `npm run test:tz` | The client suite again, under a timezone west of UTC |
| `npm run test:integration` | Integration tests against a real Postgres |
| `npm run lint` | ESLint across all three workspaces |
| `npm run typecheck` | TypeScript across all three workspaces |
| `npm run format` | Prettier, write mode |
| `npm run check` | lint + format check + typecheck + test — the full gate |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:seed` | Load demo data |

---

## Configuration

Every variable is validated at startup by `server/src/config/env.ts`. A missing
or malformed value stops the server with a message naming the variable, rather
than failing later inside a request. Full annotations are in
[`.env.example`](.env.example).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | **yes** | — | Postgres connection string |
| `JWT_SECRET` | **yes** | — | Token signing key; minimum 32 characters |
| `MIGRATION_DATABASE_URL` | no | `DATABASE_URL` | Session-pooler URL for migrations |
| `PORT` | no | `5000` | API port |
| `NODE_ENV` | no | `development` | `development` \| `test` \| `production` |
| `CORS_ORIGINS` | no | `http://localhost:5173` | Comma-separated allowed origins |
| `TRUST_PROXY` | no | `0` | Reverse proxies in front of the API. Decides whether `X-Forwarded-For` is trusted when the rate limiter reads the client IP — `1` behind a single proxy, `0` otherwise |
| `JWT_EXPIRES_IN` | no | `7d` | Token lifetime |
| `APP_TIMEZONE` | no | `Asia/Kolkata` | Where a calendar day starts for reports |
| `AI_PROVIDER` | no | `mock` | `mock` \| `gemini` |
| `GEMINI_API_KEY` | if `gemini` | — | Google AI Studio key |
| `AI_MODEL` | no | `gemini-2.5-flash` | Model used for extraction and chat |
| `AI_MAX_IMAGE_MB` | no | `5` | Upload size cap |
| `CLOUDINARY_*` | no | — | Image storage; extraction works without it |
| `LOG_LEVEL` | no | `info` | `silent` … `trace` |
| `LOG_PRETTY` | no | `false` | Human-readable logs instead of JSON |

---

## Error handling

Every non-2xx response has the same shape, without exception:

```json
{
  "error": {
    "code": "ENTRY_NOT_FOUND",
    "message": "Food entry not found.",
    "details": null
  }
}
```

`code` is a stable machine-readable value from a
[shared enum](shared/src/errors.ts), so the client branches on it rather than
matching English prose. `details` carries per-field messages for
`VALIDATION_ERROR`, which the client maps straight onto form inputs.

Every response also carries an **`X-Request-Id`** header, and every log line
emitted while serving that request carries the same id — so a report of "it
failed at 14:02" leads directly to the relevant logs.

**Cross-user access returns 404, not 403.** A 403 would confirm the record
exists and leak the id space, so a record you do not own is indistinguishable
from one that does not exist.

---

## Dates

A calorie tracker is a program about calendar days, and a calendar day is not a
span of time — it is a span of time *plus a timezone*. Nearly every date bug
found in this codebase came from losing the second half.

**The API buckets days in an explicit zone.** Every report takes a `tz`
parameter; the browser sends its own resolved zone, and Postgres groups with
`(consumed_at AT TIME ZONE $tz)::date`. Grouping in UTC files a 23:30 dinner in
Kolkata into the following day. When `tz` is omitted the server falls back to
`APP_TIMEZONE` — never to UTC, which is the failure being avoided.

**Days travel as bare `YYYY-MM-DD` strings**, with no time and no offset,
because that is what a calendar day is.

**The client converts them back to nothing.** This is the part that is easy to
get wrong twice:

```js
new Date("2026-08-15").toLocaleDateString()   // "Aug 14" in New York
```

`Date` parses a date-only string as **UTC midnight**, then `toLocaleDateString`
renders that instant in the local zone — so anywhere west of UTC the label lands
on the previous day. The server's careful bucketing is undone at the last step,
and the chart shows Friday's calories over a label reading Thursday.
[`client/src/lib/reportDates.ts`](client/src/lib/reportDates.ts) reads the three
fields of the string into the three fields of a local `Date` and performs no
conversion at all.

**The suite runs in two timezones.** The development zone here is
`Asia/Kolkata`, which is *east* of UTC — and this class of bug is invisible from
the east. `npm run test:tz` re-runs the client suite under `America/New_York`,
and it refuses to start if the zone did not actually apply, so it cannot
silently become a duplicate of the first run.

---

## Images and AI

Photograph a nutrition label or a plate of food, and the values pre-fill the
ordinary meal form.

**The AI never writes an entry.** `POST /ai/extract-nutrition` returns a draft —
its response has no entry id because nothing was created. The values land in the
same editable inputs a manual entry uses, and the user presses save. This is
enforced structurally: `extractionService` has no food-entry repository in
scope, so it *cannot* create one. A comment promising it does not would be worth
much less.

The banner above the fields is not dismissible, and says which of two things
happened, because they carry different trust:

| | Shown as | Typical confidence |
|---|---|---|
| A printed nutrition panel | "Read from a nutrition label" | 0.85 – 1.0 |
| A photo of a meal | "AI-estimated nutrition" | 0.4 – 0.8 |

### It works with no API key

`AI_PROVIDER` defaults to `mock`, an offline provider that returns deterministic
results keyed by a hash of the image. It is a **real provider selected by
configuration**, not a test double: the upload, validation, review and
persistence path is identical, and only the source of the numbers differs. So
the code exercised in tests and demos is the code that runs in production, and a
reviewer can evaluate the whole feature without signing up for anything. Values
from it are badged `sample data` in the UI.

Set `AI_PROVIDER=gemini` with a `GEMINI_API_KEY` for real readings. The
environment schema refuses to start if one is set without the other, so
"configured for Gemini but quietly serving fake data" is not a reachable state.

### What happens to an upload before a model sees it

1. The declared content type is checked against an allow-list. This only catches
   honest mistakes — a file's declared type is the client's claim about itself.
2. The size is checked against `AI_MAX_IMAGE_MB` (default 5).
3. **It is decoded.** This is the actual proof: an executable renamed to `.jpg`
   passes both checks above and fails here, because nothing but an image decodes
   as an image.
4. It is re-encoded to JPEG and capped at 1568px on the longest edge, so the
   bytes sent onward are ones this process produced rather than ones a stranger
   uploaded.

Step 4 also strips EXIF, which matters beyond correctness: phone photos carry
GPS coordinates, and a nutrition tracker has no business forwarding a user's
home address to a third-party model. Orientation is applied to the pixels before
the tag is discarded, so photos are not silently rotated.

### Trusting the model's output

The model is given a response schema so it constrains its own decoding, and its
reply is then validated against the shared Zod schema regardless. The second
step is the one that matters: a constrained decode still permits `calories: -40`,
a confidence of `3`, or a `sodium` key that should be `sodium_mg` — all
well-formed JSON, all unusable. Asking a model nicely is a way to make validation
succeed more often, not a substitute for it.

**Provenance is derived, not declared.** `source` and `aiConfidence` are not
request fields at all. When a saved entry references an extraction the user
owns, the server marks it `AI_IMAGE` with that extraction's confidence. A client
cannot badge a hand-typed meal as AI-extracted, nor launder an AI-extracted one
into looking manual.

---

## The chat assistant

Ask about your intake or log a meal in plain language. The assistant can log an
entry, look up what you ate, delete an entry, read and change your goal, and
summarise a range — six tools, and nothing else.

### It is one loop, and this repository owns it

The previous version used LangGraph over a local Ollama model. The graph was a
hundred lines of indirection around what is, in substance, five lines:

```
ask the model → did it call tools? → run them → give it the results → ask again
```

Owning the loop means the termination condition, the iteration cap and the error
handling are visible in one file and testable, rather than being properties of a
dependency.

```
POST /ai/chat  (SSE)
  │
  ├─ persist the user's message          ← before any model runs
  │
  ├─ provider.respond(…)                 ← gemini.ts | mock.ts
  │    └─ loop, max 6 iterations
  │         model returns functionCalls?
  │            ├─ yes → dispatcher.executeTool(…) → service → database
  │            │         └─ result fed back to the model
  │            └─ no  → prose
  │
  └─ persist the assistant's reply + every tool call it made
```

**The cap matters.** A model that keeps calling tools without concluding would
otherwise run until something else stopped it — a timeout, a bill, or nothing.
Six is comfortably more than a real request needs (log a meal, check the goal,
summarise: three). Hitting it is not an error: the model is told it has run out
of steps and asked to answer with what it already has.

### Tools are adapters, not logic

Every tool calls the **same service the REST layer calls**, and its arguments are
validated by the **same shared Zod schemas** — `create_food_entry` is built from
the REST create schema with `.omit()` rather than redeclared, so the two cannot
drift. A rule like "calories cannot exceed 5000" is written once and enforced
identically whether the request arrives as JSON from the form or as a tool call
from a model.

If a tool ever contains a business rule, that is a bug: it means chat and HTTP
can now disagree about what is allowed.

Two consequences worth stating:

- **A model's function call is untrusted input**, exactly like a request body,
  and arguably less trustworthy since it was generated rather than typed.
- **`userId` is not a tool parameter and no schema accepts one.** It is closed
  over by the caller, so no amount of prompting can make the assistant read or
  write another user's data. The branded `UserId` type means an unscoped service
  call would not compile.

`dispatcher.ts` has no SDK import at all — it takes a tool name and a bag of
arguments — so the entire tool surface is tested without a network call or an
API key.

### Failure is a message, not an exception

A model that omits a required argument, or invents a tool name, gets a
correctable error back and another turn:

```
Invalid arguments for create_food_entry. calories: Required
There is no tool called "delete_all_entries". Available tools: create_food_entry, …
```

Throwing would end the turn with a failure the user cannot act on. Only the
model sees these strings, so they are written for a model.

### It works with no API key

`AI_PROVIDER=mock` is the default here too, and the mock assistant is **not a
canned-response stub**: it reads the message with keyword rules, calls the real
tools through the real dispatcher, and answers from what they actually return.
Logging a meal in chat genuinely writes an entry; asking about the week genuinely
reads it back. The tool layer, validation, ownership scoping, persistence and UI
are all exercised identically to the Gemini path — only the thing choosing which
tool to call differs. What it obviously cannot do is understand language, and it
says so rather than pretending.

### Streaming

SSE, not WebSockets: the traffic is one-way and server-to-client over ordinary
HTTP, so a second protocol and a connection lifecycle would buy nothing. The
stream always terminates with `done` or `error`, never silence, so the client
never has to guess whether a turn is still running.

The client reads it with `fetch` rather than `EventSource`, which cannot issue a
POST and cannot set an `Authorization` header — the latter would force the token
into the query string, where it would land in server logs and browser history.

Tool calls are surfaced as cards as they happen, using the tool's **real result**
rather than the model's description of it. An assistant that writes to your data
should not do so invisibly. And a meal logged in chat invalidates the same query
keys as the entry form, so the dashboard updates live — chat is a second way into
the application, not a second application.

---

## Data visualisation

Seven visualisations run on one small design system in
[`client/src/components/charts/`](client/src/components/charts): a palette, a
tooltip, a frame, and a legend.

**Colour encodes meaning, and lives in one place.** `--chart-protein` is the
same blue on the dashboard rings, the macro chart and the goal comparison,
because all three read the same token. Before this, `#3b82f6` appeared in three
files meaning "protein" and was written down in none of them — so the dark theme
rendered a palette tuned for white paper, and nothing could be restyled without
finding every copy. The tokens are defined for both themes and resolve through
`var()` inside the SVG, so a chart re-colours on a theme switch without
re-rendering.

**Every chart is readable without seeing it.** A chart is a picture of data, and
`aria-label="Calorie trend chart"` announces that a picture exists — the
accessibility equivalent of alt text reading "image". Instead each chart renders
its own figures as a real `<table>`, visually hidden, with a caption, column
headers and row headers; the SVG is `aria-hidden`, because letting a screen
reader walk recharts' unlabelled paths produces noise that obstructs reaching
the numbers. Assistive technology gets data it can navigate by row and column,
and sighted users get the chart. Neither is a degraded version of the other.

This is also what most of the chart tests assert against. jsdom reports every
element as zero by zero, so `ResponsiveContainer` renders no plot at all — but
the table carries exactly the numbers the plot is drawn from, so a bug in the
maths fails there.

**Three choices worth defending:**

- **Goal-vs-actual is plotted as percent of target, not raw amounts.** The
  obvious chart puts a 2400 kcal bar and a 70 g fat bar on one axis, where fat
  occupies about three percent of the width and its comparison is unreadable.
  Normalising gives all four rows the same axis and the same meaning; the raw
  figures are listed under the plot and read out in full by the table.
- **The macro split is computed from energy, not mass.** 30 g of fat and 30 g of
  carbohydrate are the same bar height by weight and nearly double the calories
  on one side, so a 100%-stacked chart of grams would claim a balanced diet for
  one taking most of its energy from fat. The toggle converts at 4/4/9 kcal per
  gram and says so on the card.
- **The trend average covers logged days only.** Including untouched days would
  turn "your average intake" into "your average assuming you fasted on the days
  you forgot to log" — a different and much less useful number, and the one a
  reader would take at face value.

Empty states are never a chart of zeros. A flat line along the axis is a claim,
and "you logged nothing" and "you genuinely ate nothing" must not render
identically.

---

## Testing

```bash
npm test                  # unit — fast, no database required
npm run test:tz           # the client suite again, west of UTC
npm run test:integration  # needs docker compose up -d db && npm run db:migrate
npm run coverage          # both server suites, one report (needs a database)
```

**379 tests.** 214 unit — 12 shared, 113 server, 89 client — and 165
integration, plus the client suite re-run under a timezone west of UTC.

- **Unit** — Vitest across all three workspaces. Supertest drives the Express
  app in-process, so route and error-envelope behaviour is covered without a
  network listener.
- **Integration** — run against a **real Postgres**, each test wrapped in a
  transaction that is always rolled back. No mocked ORM and no SQLite stand-in:
  the subjects are check constraints, an `EXCLUDE` constraint and cascade
  behaviour, none of which exist outside a real Postgres, so testing them
  against a fake would prove nothing.
- **The journey test** runs one user's whole first session in order — register,
  set a goal, log breakfast, log a late dinner, read every report, correct an
  entry, delete one, sign in again. Every other suite is organised by endpoint,
  which finds bugs but cannot notice that the *sequence* is broken.

The AI provider is the one dependency that is stubbed.

### Coverage

`npm run coverage` runs both server suites into one report: **88% of statements,
82% of branches**.

It is one report on purpose. Either suite alone is misleading in the opposite
direction — the unit config points `DATABASE_URL` at a closed port, so anything
behind a query looks dead, while the integration config has a real database, so
every branch that only fires *without* one (the degraded health probe, the
unconfigured-Cloudinary path) looks dead instead. Reading one number and calling
it coverage is how a gap gets closed on paper.

What is not covered, and why:

| Uncovered | Reason |
|---|---|
| `ai/gemini.ts`, `ai/chat/gemini.ts` | Reached only with a real `GEMINI_API_KEY`. Everything around them — prompt assembly, response parsing, schema validation, the tool dispatcher — is tested separately, so the untested part is the SDK call itself |
| `ai/prompts.ts`, `ai/chat/prompt.ts` | Prompt text, built only on the Gemini path |
| `index.ts`, `db/migrate.ts`, `db/seed.ts` | Entry points and scripts. Excluded from the report rather than left to drag the number down — a test asserting `app.listen` was called proves nothing |
| `db/schema/**` | Table declarations. Their constraints *are* tested, by 30 integration tests that assert each violated constraint by name, but the tool sees unexecuted declarations |

### Data model

The database is not merely a store; the invariants live in it.

| Guarantee | Enforced by |
|---|---|
| At most one goal applies to a user on any given day | `EXCLUDE USING gist` over `(user_id, daterange)` |
| A hand-typed entry cannot carry an AI confidence score | `food_entries_manual_has_no_confidence` |
| Calories are within 0–5000 per entry | `food_entries_calories_range` |
| Email is stored lower-cased, so a lookup cannot silently miss | `users_email_lowercase` + unique |
| Deleting a user removes their entries, goals, images and messages | `ON DELETE CASCADE` |
| Deleting an image keeps the entry and clears the reference | `ON DELETE SET NULL` |

Each row above has a test that asserts the constraint fires *by name* — so a
test cannot pass because some unrelated error was thrown.

---

## Current state

Phases 0 through 8 of [the plan](docs/IMPLEMENTATION_PLAN.md) are complete.

**Working now**
- npm workspaces, strict TypeScript, one ESLint and Prettier config for the repo
- Environment validated at boot; `process.env` is read in exactly one file
- Structured JSON logging with request-id correlation
- The single error envelope, the `AppError` hierarchy, and a 404 handler
- `GET /api/v1/health`, reporting Postgres reachability
- **The full Postgres schema** — five tables, three enums, five query indexes,
  nineteen check constraints and the goal-overlap exclusion constraint, under
  versioned migrations
- **A deterministic seed** producing 14 days of realistic data
- **The whole API on Postgres** — meals, goals, auth and reports, through
  repositories → services → thin routes. MongoDB and Mongoose are gone.
- **Timezone-correct reports**, bucketed with `AT TIME ZONE` and gap-filled by
  `generate_series` — and correct *through to the axis labels*, which is a
  separate problem with the same root cause (see [Dates](#dates))
- **All four required visualisations** — calorie trend with the target that
  applied on each day, macro breakdown, micronutrient summary, and goal vs
  actual both averaged and day by day
- **The web client on TanStack Query**, sharing the API's own Zod schemas
- **AI nutrition extraction from a photo**, on Gemini or on the offline mock
  provider that is the default — so the feature works with no API key and
  nothing to install. Uploads are decoded, re-encoded and stripped of EXIF
  before a model sees them (see [Images and AI](#images-and-ai))
- **A conversational assistant** that logs meals and answers questions about
  intake, through six tools that call the same services the REST layer uses
  (see [The chat assistant](#the-chat-assistant))
- **A design system for the charts** — one palette, one tooltip, one frame, and
  every chart publishing its own figures as a real table for screen readers
  (see [Data visualisation](#data-visualisation))
- **Session expiry handled once**, clearing the auth state *and* the query cache
  before redirecting, so the next person to sign in on a shared browser cannot
  see the previous user's meals
- 379 tests passing: 214 unit (12 shared, 113 server, 89 client) and 165
  integration, at 88% statement coverage across the server. The client suite
  runs a second time under a timezone west of UTC

**Not yet done**
- Bulk PDF import, the one bonus feature deliberately out of scope.
- Deployment. The application runs locally against Docker or Supabase; nothing
  is hosted yet.

---

## Assumptions and non-goals

- **Bulk PDF import is not implemented.** It is the one bonus feature that is
  out of scope; the other two (conversational chat, multi-user) are in.
- **Micronutrients use a fixed 12-key catalog** rather than free-form keys.
  Free-form keys make the micronutrient report meaningless, because `sodium_mg`,
  `sodium` and `Sodium` become three rows that never sum.
- **Report days are bucketed in an explicit timezone**, not UTC. Grouping by UTC
  misfiles late-evening meals into the following day.
- **AI output is always a draft.** Extraction never writes a food entry; the
  values pre-fill an editable form and the user saves explicitly.
