# Healthify AI

A personal calorie and nutrition tracker. Log meals, set goals, see macro and
micronutrient trends, extract nutrition from a photo of a plate or a nutrition
label, and do all of it through a conversational assistant.

**[Live app](https://healthify-raunak.vercel.app)** · **[▶ Watch the demo](https://drive.google.com/file/d/1lneku3Oq9a924MAWisJPrOqlFAzJQ0Sg/view?usp=sharing)**

Sign in with **demo@healthify.app** / **demo1234** — the account comes with two
weeks of meals and two goals, so the reports have real shape immediately.

> The API is on a free Render instance, which sleeps after 15 minutes of
> inactivity. The first request wakes it and can take up to a minute; everything
> after that is normal speed.

**Everything runs with no API keys.** Both AI features default to offline
providers, so the whole application — including image extraction and chat — works
from a clean clone with nothing to sign up for.

---

## Features

| Feature | Notes |
|---|---|
| **Meal logging** | Entries by meal type with quantity, calories, macros and micronutrients; search, date-range and meal-type filters, pagination |
| **Goals** | Daily calorie, macro and weight targets over a date range; the app resolves which goal applied on any given day |
| **Dashboard** | Today's progress against the active goal, where the day's calories came from, and a weekly trend |
| **Reports** | Calorie trend against each day's own target, macro breakdown in grams or share of energy, micronutrient summary, goal vs actual |
| **AI image extraction** | Upload a label or a meal photo; values pre-fill the entry form for review before saving |
| **AI chat** *(bonus)* | Log meals and ask about intake in plain language |
| **Multi-user** *(bonus)* | JWT signup and login; every record is scoped to its owner |

Bulk PDF import — the third bonus — is not implemented.

---

## Architecture

```
Browser  (React 19 + Vite)
    │  REST + SSE   (Vite proxies /api to :8000 in development)
    ▼
API      (Express 4 + TypeScript)
    ├── Postgres      via Drizzle ORM — all application data
    ├── Cloudinary    image storage (optional)
    └── Gemini        AI extraction and chat (offline mock by default)
```

```
client/    React + Vite web app
server/    Express REST API
shared/    Zod schemas, types and constants used by BOTH sides
```

The client holds no database credentials and never queries the database.

`shared/` is why the two halves cannot drift: a schema is declared once, then
validates the request on the server, types the client call, and drives the form.
A mismatch is a compile error, not a runtime surprise.

Inside `server/`: **route → service → repository → database.** Routes parse and
respond. Services hold the rules and never see `req`/`res`. Repositories hold no
rules, and every method takes the owning user id as a required parameter, so an
unscoped query cannot be written by accident.

---

## Setup

**Prerequisites:** Node.js 20+, and Docker (or a free [Supabase](https://supabase.com) project).

```bash
npm install
cp .env.example .env

docker compose up -d db     # Postgres on :5433
npm run db:migrate
npm run db:seed

npm run dev                 # API :8000, web client :3000
```

Then open **http://localhost:3000**.

Sign in with the seeded account:

```
demo@healthify.app / demo1234
```

It comes with 14 days of meals and two goals, so the reports have real shape.
The seed is deterministic and replaces its own data rather than accumulating.
You can also create your own account from the sign-up page.

Check the API is healthy:

```bash
curl http://localhost:8000/api/v1/health
# {"status":"ok","database":"ok","version":"1.0.0","timestamp":"..."}
```

`"status":"degraded"` means the API is up but cannot reach Postgres.

### Using Supabase instead of Docker

Copy two connection strings from Project Settings → Database:

```bash
DATABASE_URL=...pooler.supabase.com:6543/postgres            # transaction pooler
MIGRATION_DATABASE_URL=...pooler.supabase.com:5432/postgres  # session pooler
```

The two ports are not interchangeable — the transaction pooler (6543) cannot run
DDL or prepared statements. The app detects the port and disables prepared
statements itself; migrations need the session pooler (5432).

---

## Commands

| Command | Does |
|---|---|
| `npm run dev` | API and client together, both hot-reloading |
| `npm run build` | Production build of both |
| `npm test` | Unit tests, all workspaces — no database needed |
| `npm run test:integration` | Integration tests against a real Postgres |
| `npm run test:tz` | The client suite again, in a timezone west of UTC |
| `npm run coverage` | Both server suites, one report |
| `npm run check` | lint + format + typecheck + test |
| `npm run db:migrate` / `db:seed` | Schema, then demo data |

---

## Configuration

Validated at startup by `server/src/config/env.ts`; a missing or malformed value
stops the server with a message naming the variable. Annotated in
[`.env.example`](.env.example).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | **yes** | — | Postgres connection string |
| `JWT_SECRET` | **yes** | — | Token signing key, min 32 chars |
| `MIGRATION_DATABASE_URL` | no | `DATABASE_URL` | Session-pooler URL for migrations |
| `PORT` | no | `8000` | API port |
| `NODE_ENV` | no | `development` | `development` \| `test` \| `production` |
| `CORS_ORIGINS` | no | `http://localhost:3000` | Comma-separated allowed origins |
| `TRUST_PROXY` | no | `0` | Reverse proxies in front of the API — set to `1` behind one, or the rate limiter buckets every user together |
| `JWT_EXPIRES_IN` | no | `7d` | Token lifetime |
| `APP_TIMEZONE` | no | `Asia/Kolkata` | Where a calendar day starts when a request omits `tz` |
| `AI_PROVIDER` | no | `mock` | `mock` \| `gemini` |
| `GEMINI_API_KEY` | if `gemini` | — | Google AI Studio key |
| `AI_MODEL` | no | `gemini-3.5-flash` | Vision model, for photo extraction |
| `AI_CHAT_MODEL` | no | `gemini-3.1-flash-lite` | Chat model, chosen for latency |
| `AI_MAX_IMAGE_MB` | no | `5` | Upload size cap |
| `CLOUDINARY_*` | no | — | Image storage; extraction works without it |
| `LOG_LEVEL` / `LOG_PRETTY` | no | `info` / `false` | Logging |

---

## API

Base path `/api/v1`. Everything except `/health` and the two auth endpoints
requires `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness plus database reachability |
| `POST` | `/auth/register` · `/auth/login` | Returns a token and the user |
| `GET` | `/auth/me` | The current user |
| `GET` | `/food-entries` | List — `from`, `to`, `mealType`, `search`, `page`, `pageSize`, `sort` |
| `POST` | `/food-entries` | Create |
| `GET` `PATCH` `DELETE` | `/food-entries/:id` | Read, partial update, delete |
| `GET` | `/goals` | Paginated history |
| `GET` | `/goals/active?date=` | The goal in force on a date |
| `POST` | `/goals` | Create — overlapping ranges are rejected |
| `PATCH` `DELETE` | `/goals/:id` | Update, delete |
| `GET` | `/reports/summary?date=&tz=` | The whole dashboard in one request |
| `GET` | `/reports/calories` · `/macros` · `/micros` · `/goals` | `from`, `to`, `tz` |
| `POST` | `/ai/extract-nutrition` | Multipart image → a nutrition draft |
| `POST` | `/ai/chat` | A chat turn, streamed as SSE |
| `GET` | `/ai/chat/history` | Paginated transcript |

### Errors

Every non-2xx response has the same shape:

```json
{ "error": { "code": "ENTRY_NOT_FOUND", "message": "Food entry not found.", "details": null } }
```

`code` is a stable value from a [shared enum](shared/src/errors.ts), so the
client branches on it rather than on English. `details` carries per-field
messages for `VALIDATION_ERROR`, which the client maps onto form inputs.

Every response carries `X-Request-Id`, and every log line for that request
carries the same id.

---

## AI providers

Both AI features run on an **offline provider by default** (`AI_PROVIDER=mock`).
These are real providers selected by configuration, not test doubles — the
upload, validation, tool-execution and persistence paths are identical, and only
the source of the numbers differs. Logging a meal through the mock assistant
genuinely writes an entry.

For real inference, set `AI_PROVIDER=gemini` and `GEMINI_API_KEY`. The
environment schema refuses to start if one is set without the other, so
"configured for Gemini but quietly serving sample data" is unreachable.

**Extraction never writes an entry.** It returns a draft; the values land in the
same editable form a manual entry uses and the user presses save. This is
structural — the extraction service has no food-entry repository in scope, so it
cannot create one. Values it produced are badged in the UI, and label reads and
plate estimates are labelled differently because they carry different confidence.

**Before a model sees an upload** the declared type is checked, the size is
capped, the bytes are *decoded* to prove it is really an image, and it is
re-encoded and downscaled — which also strips EXIF, so phone GPS coordinates are
not forwarded to a third party.

**The chat assistant** has six tools: log an entry, list entries, delete an
entry, read the goal, update the goal, summarise a range. Each is a thin adapter
over the same service the REST layer uses, validated by the same shared Zod
schemas, so a rule is enforced identically whether it arrives as JSON or as a
tool call. `userId` is not a tool parameter and no schema accepts one — it is
closed over by the caller, so no prompt can reach another user's data. The loop
is hand-written with a six-iteration cap; invalid tool input returns a
correctable error to the model rather than throwing.

---

## Testing

```bash
npm test                  # 214 unit — no database required
npm run test:integration  # 165 integration — needs Postgres
npm run test:tz           # the client suite, west of UTC
npm run coverage          # both server suites, one report
```

**379 tests.** Integration tests run against a **real Postgres**, most inside a
transaction that is rolled back. No mocked ORM and no SQLite stand-in: the
subjects are check constraints, an `EXCLUDE` constraint and cascade behaviour,
none of which exist outside a real Postgres. The AI provider is the one
dependency that is stubbed.

Server coverage is **88% of statements, 82% of branches**. What is left is
almost entirely the two Gemini modules and their prompt text, which need a real
API key — everything around them (prompt assembly, response parsing, schema
validation, the tool dispatcher) is tested separately.

### The database holds the invariants

| Guarantee | Enforced by |
|---|---|
| At most one goal applies to a user on any day | `EXCLUDE USING gist` over `(user_id, daterange)` |
| A hand-typed entry cannot carry an AI confidence score | `food_entries_manual_has_no_confidence` |
| Calories are within 0–5000 per entry | `food_entries_calories_range` |
| Email is stored lower-cased, so a lookup cannot silently miss | `users_email_lowercase` + unique |
| Deleting a user removes their entries, goals, images and messages | `ON DELETE CASCADE` |
| Deleting an image keeps the entry and clears the reference | `ON DELETE SET NULL` |

Each has a test asserting the constraint fires *by name*, so a test cannot pass
because some unrelated error was thrown.

---

## Design decisions

**Dates are the hard part of a calorie tracker.** A calendar day is a span of
time *plus a timezone*. Reports take a `tz` parameter, the browser sends its own
resolved zone, and Postgres groups with `(consumed_at AT TIME ZONE $tz)::date` —
grouping in UTC files a 23:30 dinner in Kolkata into the next day. Days travel as
bare `YYYY-MM-DD` strings. The client never passes those to `new Date()`, because
`new Date("2026-08-15")` parses as UTC midnight and renders as *14 August*
anywhere west of UTC. `npm run test:tz` re-runs the client suite in New York,
because this bug is invisible from a zone east of UTC.

**Cross-user access returns 404, not 403.** A 403 confirms the record exists and
leaks the id space, so a record you do not own is indistinguishable from one that
does not exist.

**Provenance is derived, never declared.** `source` and `aiConfidence` are not
request fields. The server marks an entry as AI-derived only when it references
an extraction the caller owns, so a client can neither forge an AI badge nor
launder an AI-extracted entry into looking hand-typed.

**Micronutrients use a fixed 12-key catalog.** Free-form keys make the
micronutrient report meaningless, because `sodium_mg`, `sodium` and `Sodium`
become three rows that never sum.

**Charts say what the data supports.** Goal-vs-actual is plotted as percent of
target rather than raw amounts, because a 2400 kcal bar and a 70 g fat bar on one
axis leave fat at three percent of the width. The macro split converts through
4/4/9 kcal per gram rather than dividing grams, because 30 g of fat is nearly
double the energy of 30 g of carbohydrate. The trend average covers logged days
only. Empty states are never a chart of zeros — "you logged nothing" and "you ate
nothing" must not render identically. Every chart also publishes its figures as a
visually-hidden `<table>`, so a screen reader gets the data rather than an
`aria-label` announcing that a picture exists.

**Strict TypeScript**, including `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`. Stricter than most codebases run; the cost is
occasional friction, the benefit is that a class of bug cannot reach review.

---

## Trade-offs

- **In-memory rate limiting.** One API process, and the goal is to blunt scripted
  guessing rather than survive a distributed attack. A second instance would need
  a shared store.
- **Chat history is capped at 10 turns** of context. An unbounded transcript
  grows the cost of every later turn, and the tools mean the model looks data up
  rather than remembering it.
- **The assistant has six tools, not every endpoint.** An assistant that can call
  everything is one whose mistakes can reach everything. Notably absent: creating
  or deleting goals, editing an entry, anything touching the account.
- **Profile editing and password change were dropped.** Doing them properly needs
  re-authentication, email-change verification and session invalidation; half of
  that is worse than none. The profile page is a read-only summary.
- **Images are optional.** With no Cloudinary credentials the upload is skipped
  and extraction still works — the photo simply is not kept.

---

## Known limitations

- **Bulk PDF import is not implemented.**
- **Not deployed.** The app runs locally against Docker or Supabase.
- **The assistant's `update_goal` tool can change your targets.** It is guarded
  in the prompt and requires an explicit request, but a prompt is not an
  enforcement mechanism; a UI confirmation step would be the real fix.
- **The offline chat assistant cannot understand language.** It handles a handful
  of phrasings with keyword rules and says so plainly rather than pretending.
  Real conversation needs a Gemini key.
- **Gemini itself is unverified end to end.** Every layer around it is tested,
  but no run has been made against the live API.
- **`npm audit` reports 4 moderate advisories**, all `esbuild` reached through
  `drizzle-kit`, a development-only dependency not present in the production
  build.
- **Supabase free-tier projects pause after a week idle**, so the first request
  after a break can fail.
