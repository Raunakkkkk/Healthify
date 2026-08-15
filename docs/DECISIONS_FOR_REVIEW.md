# Decisions parked for review

Non-blocking calls made during implementation. Each was decided one way so work
could continue; none needs an answer before the next phase. Review after the
implementation phases are complete, and we can change any of them.

**Legend** — 🟡 wants a decision · 🟢 resolved, listed for visibility

---

## 🟡 1. Should the planning docs ship inside the repo?

**Status:** currently yes — `docs/IMPLEMENTATION_PLAN.md` and `docs/ORIGINAL_DESIGN_NOTES.md`.

**For:** a decision-locked plan with defect traceability is unusually strong
evidence of engineering judgment, and the assignment grades documentation.

**Against:** `IMPLEMENTATION_PLAN.md` §3 enumerates 15 defects in the previous
version of this codebase and states plainly that the app was rebuilt. A reviewer
reading it learns the first version had a reports bug that returned zeros in IST.

**Options:** keep both · keep only the plan, drop the older design notes · move
both out of the repo before submission.

**Decide before:** submission. Nothing depends on it until then.

---

## 🟡 2. Strict TypeScript flags — keep or relax?

**Status:** enabled in `tsconfig.base.json` — `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`, on top of `strict`.

Turning these on surfaced **17 latent bugs** in the existing code on the first
run, including `MealTimeline.tsx` indexing an object with a possibly-`undefined`
key and `middleware/auth.ts` casting an unverified JWT payload. All 17 are fixed.

They are stricter than most codebases run. The cost is occasional friction
(`?? ""`, `| undefined` on optional props); the benefit is that this class of
bug cannot reach review. Recommend keeping.

---

## 🟡 3. API base path changed from `/api` to `/api/v1`

Versioning the API is standard and cheap to do now, expensive later. But it is a
breaking change for anything already pointing at `/api`. The Vite dev proxy
forwards `/api` unchanged, so local development is unaffected.

Confirm no deployed client depends on the old path.

---

## 🟢 4. Phase 2/3 boundary — the Postgres cutover must be atomic

Discovered while sequencing Phase 0. The plan had Phase 2 migrate food entries
and Phase 3 migrate goals, but `reportService` reads entries *and* goals
together. Splitting the cutover across two phases leaves the reports screen
broken in between, which violates the plan's own "runnable at every phase
boundary" rule.

**Decided:** Phase 2 moves *all* data access to Postgres in one step (entries,
goals, auth, chat history). Same total work, no broken window.

**Outcome:** the cutover carried Phase 3 with it entirely, and the report
queries were written correctly rather than ported and later rewritten — so
Phase 4's *backend* was done too. Both phases are now marked complete on that
basis, and §13.1 of the plan records exactly what shipped where. Phase 4's own
work turned out to be the client half of the same timezone bug, which nobody had
looked at: see item 12 below.

---

## 🟡 5. Profile editing and password change were dropped

`ProfilePage` used to edit the profile and change the password through
`/user/*`. Neither is an assignment requirement, and doing them properly means
re-authentication before a password change, a verification flow for an email
change, and invalidating existing tokens afterwards. Half of that is worse than
none of it.

The page is now a read-only account summary plus sign-out. Say the word and it
comes back, done properly, as its own phase.

---

## 🟢 14. A cross-user hole in `imageId`, and how it was found

Raised because it is the one genuine security defect introduced by this
codebase rather than inherited, and because of how it surfaced.

`imageId` is one of the few fields a client may set that points at another row.
Neither the create nor the update path checked who owned it, so any user could
attach their entry to a stranger's upload and read that person's extraction and
stored photo URL through their own entry. Both paths now resolve the image
against the caller first.

It was found by a test written to assert the property, not by reading the code —
the test failed on its first run with "expected 201 not to be 201". The lesson
is the one worth keeping: the ownership checks on entries and goals were
deliberate and thorough, and this field was simply not thought of. Writing the
isolation test for a *new* reference field is what caught it.

---

## 🟡 15. Unknown model fields are logged and dropped, not fatal

A test originally asserted that an unexpected top-level key in a model's reply
should fail the whole extraction. It did not, because fields are mapped through
an explicit allow-list and a volunteered key never reaches the schema.

Rather than force the harsher behaviour, the decision went the other way:
failing a user's upload because a model added a field would be brittle, and
models add fields. The key is logged — it is the first visible sign that the
prompt and the parser have drifted apart — and ignored. Unknown *micronutrient*
keys remain a hard rejection, because those carry values that would otherwise be
silently lost or split a report row in two.

Flagged because a test was changed to match the code. That is usually the wrong
direction, and it deserves a second opinion.

---

## 🟢 16. The SSE stream was silently suppressed, and a test caught it

The chat route tracked client disconnects with `req.on("close")`. For a request
whose JSON body has already been parsed, that event fires immediately — the
request stream is finished — so the handler decided the client had gone before
writing the first event, and suppressed all of them.

The failure mode is the nasty kind: the turn ran, the tools executed, the
transcript persisted correctly, and the browser received an empty stream. Every
server-side assertion would have passed. It was caught only because the route
test asserted on the *events*, and it initially looked like a test bug —
supertest silently discards a `text/event-stream` body, which sent the first
investigation in the wrong direction.

Worth knowing for Phase 7 onward: `res.on("close")` is the correct hook, and
SSE cannot be tested through a buffering HTTP client.

---

## 🟡 17. The chat assistant's tool set is deliberately small

Six tools: log an entry, list entries, delete an entry, read the goal, update
the goal, summarise a range. Notably absent — creating or deleting *goals*,
editing an existing entry, and anything touching the user's account.

The reasoning is blast radius: an assistant that can call everything is an
assistant whose mistakes can reach everything, and these six cover the tasks the
assignment demonstrates. Adding one is a small change (a definition plus a
dispatcher case plus a test), so this is easy to revisit — but it should be a
decision rather than a default.

`update_goal` is the one that gives me most pause. It is guarded in the prompt
("never adjust a goal to make their intake look better") and requires an
explicit request, but a prompt is not an enforcement mechanism. Consider whether
goal changes should be confirmed in the UI before they apply.

---

## 🟡 18. The goal chart now shows percentages, not amounts

`GoalComparison` plotted the daily average and the target for calories and each
macro as side-by-side bars on one shared axis. Against the seeded data that is a
1461 kcal bar next to a 51 g fat bar: fat renders at roughly three percent of
the width, and three of the four comparisons the chart exists to show are
unreadable.

It now plots each measure as a percentage of its own target, with a rule at
100%. Every row is on the same axis and means the same thing. The raw figures
are not lost — they are listed under the plot, and the tooltip and the
accessible table both read them out in full.

Flagged because it is a real change in what the chart says, not a restyle. The
alternative — four small charts, one per measure, each with its own axis — keeps
the original units but costs four times the space and makes the *comparison*
between measures harder, which is the question being asked.

---

## 🟡 19. The macro split is computed from energy, not grams

The macro chart gained a "% split" mode, and it converts through the Atwater
factors (4/4/9 kcal per gram) rather than dividing the gram figures.

This matters more than it sounds. 30 g of fat and 30 g of carbohydrate are the
same bar height by mass and nearly double the energy on one side, so a
100%-stacked chart of grams would describe a diet taking most of its calories
from fat as balanced. The card says which basis is in use.

Worth a second opinion because it is the one place the client computes a
nutritional quantity rather than displaying one the API returned. It could
reasonably move server-side into `/reports/macros`.

---

## 🟢 20. A 401 did nothing, and the fix had to clear the cache too

`ApiError.isUnauthorized` had existed since Phase 0 and nothing read it. An
expired token therefore left every screen showing a generic error with a dead
session behind it, and no way back to the login page except editing the URL.

Recorded because of what the fix needed beyond the obvious. Clearing the auth
store is not enough — the **query cache** has to go as well, or the next person
to sign in on the same browser sees the previous user's meals for the moment
before the refetch lands. On a shared machine that is a data leak, not a
rendering glitch. And the handler must fire exactly once: every screen opens
four or five queries together, so an expiry produces four or five simultaneous
401s that would otherwise race four or five redirects.

The case that must *not* fire is the interesting one. A 401 from the login form
is a wrong password — an expected answer the form reports in place — so the
handler only runs when a token was actually sent.

---

## 🟡 21. `TRUST_PROXY` is a required decision before deployment

Found by a warning while testing the rate limiter, and it is the one item here
that will bite in production rather than in review.

`req.ip` is what the login limiter counts against. Behind a reverse proxy —
Render, Railway, Fly, any load balancer — Express reports the *proxy's* address
for every request unless told otherwise, so all users share one bucket and
twenty bad passwords from one attacker lock out everybody. Setting `trust proxy`
unconditionally is worse: with no proxy in front, any client can send
`X-Forwarded-For` and get a fresh budget per request, which removes the limiter
entirely.

Neither default is safe in the other's deployment, so it is an explicit
variable, `TRUST_PROXY`, defaulting to **0**. Whoever deploys must set it to 1.
Flagged here so that decision is not discovered by an incident.

---

## 🟢 22. Four error classes deleted, their codes kept

`InvalidDateRangeError`, `InvalidPaginationError`, `ForbiddenError` and
`AiUnavailableError` were never constructed anywhere. The first two were
superseded by schema validation, which reports the offending field rather than
one opaque message; `ForbiddenError` by the decision to answer 404 for another
user's resource rather than confirm it exists; `AiUnavailableError` by nothing —
it was written and never used.

The classes are gone. The **codes stay** in `ERROR_STATUS`, because removing one
is a breaking change to the API's contract and a client may still branch on it.
Recorded because deleting an error type looks like removing a capability, and it
is worth being able to point at the reason.

---

## 🟡 23. A comment promised a test that did not exist

`routes/auth.ts` stated that the login rate limiter was "covered by a dedicated
test that enables it explicitly". It was not, and `skip: () => isTest` meant the
limiter had never executed in any suite.

Raised not for the fix — the test exists now — but because it is the failure a
reviewer cannot see. Every other claim in this codebase's comments is the kind
of thing that gets believed rather than checked, and this one happened to be
checkable. Worth a sweep if anyone has the appetite: a comment asserting that
something is tested is a claim, and claims should be verifiable.

---

## 🟢 6. Chat and image-upload UI removed for now — both are back

Their endpoints returned `AI_UNAVAILABLE` (503) during the migration, so the
components could only have shown an error. `ChatFab`, `ChatPanel`,
`useNutriChat` and `ImageUpload` were deleted.

**Both are back.** `ImageUpload` returned in Phase 5 and `ChatFab`/`ChatPanel`
in Phase 6, rebuilt against the provider interfaces, and both work with no API
key because the offline providers are the default. Chat *history* has been on
Postgres and served normally throughout.

`useNutriChat` was not restored under that name — the replacement is
`useChatHistory` (server state, in the query cache) plus `useSendMessage` (the
in-flight stream, in component state), which is the split the plan called for.

---

## 🟢 7. API field names are camelCase, not snake_case

The plan's §8 inherited `page_size` / `meal_type` / `protein_g` from the
abandoned Python draft, where snake_case is idiomatic. In an all-TypeScript
monorepo it forces a mapping layer at every boundary for no benefit, and it
would defeat the point of sharing schemas between the two halves. The API is
camelCase throughout.

---

## 🟢 8. Zod is re-exported from `shared`, and nothing imports it directly

npm hoisted Zod **4** to the workspace root (drizzle-kit depends on
`zod-validation-error`), which pushed a nested copy of Zod 3 into each of the
three workspaces. A schema defined in `shared` then threw a `ZodError` from its
own copy, while the API's error middleware tested `instanceof ZodError` against
a different one — the check silently returned false, and **every validation
failure surfaced as a 500 with a raw Zod dump instead of a 422 with per-field
details**.

`shared/src/zod.ts` is now the single source of `z` and `ZodError`, and `zod` is
no longer a direct dependency of `server` or `client`. Worth knowing about
because the symptom pointed nowhere near the cause.

---

## 🟢 9. Project name settled on "Healthify AI"

The repo said `Healthify-AI`, the README said "NutriTrack", and `package.json`
said `typeface-assignment`. Now consistently "Healthify AI" (`healthify-ai`,
`@healthify/server`, `@healthify/client`, `@healthify/shared`).

---

## 🟢 6. Zod stays on 3.x until Phase 6

The client declared Zod **4** but never imported it; the server uses Zod **3**,
including inside LangChain code that requires 3.x. Unified on 3.x, which is
zero-risk today. Worth upgrading to Zod 4 once LangChain is removed in Phase 6.

---

## 🟢 7. `legacy-peer-deps=true` removed

`server/.npmrc` forced npm to ignore peer-dependency conflicts. Installation
succeeds without it, so it was deleted rather than carried forward — it was
masking nothing and would have hidden a real conflict later.

---

## 🟢 8. Known vulnerabilities, and when they clear

`npm audit` after Phase 0: **1 high, 10 moderate**.

| Package | Severity | Resolution |
|---|---|---|
| `drizzle-orm` | high — SQL injection via unescaped identifiers | **Fixed now.** Upgraded to 0.45.2 before writing any query against it. |
| `langsmith` | high — SSRF, prototype pollution | Transitive via LangChain. Disappears in Phase 6 when LangChain is removed. |
| `@langchain/*` | moderate | Same — removed in Phases 5–6. |
| `esbuild` | moderate — dev server only | Transitive via `drizzle-kit`. Not reachable in production. |
| `multer` 1.x | deprecated, vulnerable | Upgrade to 2.x in Phase 5, when the upload path is rewritten anyway. |

Net effect: everything except `multer` clears as a side effect of work already
planned. Worth re-running `npm audit` at Phase 9 and recording the result in the
README.

---

## 🟢 9. axios kept alongside the new API client

`client/src/lib/api-client.ts` (typed, `fetch`-based, error-envelope aware) is
the client going forward. The old axios instance in `client/src/lib/api.ts`
stays until the Zustand stores that use it are migrated in Phases 2–6, then both
it and axios are deleted. Two HTTP clients coexisting is deliberate and
temporary.

---

## 🟢 12. The timezone bug had a second copy in the browser

Worth reading even though nothing needs deciding, because it is the most
instructive thing found so far.

Defect 3.1 was "reports group days in UTC". That was fixed in SQL during
Phase 2 and verified across three timezones. It was still wrong on screen,
because every chart did this:

```js
new Date("2026-08-15").toLocaleDateString(...)   // "Aug 14" in New York
```

`Date` parses a **date-only** ISO string as UTC midnight, and
`toLocaleDateString` then renders that instant in the browser's zone. West of
UTC it lands on the previous day, so each axis label sat one day off the bar it
belonged to. The server was right and the screen was wrong.

The lesson is that fixing a bug in the layer where it was found is not the same
as fixing it. `client/src/lib/reportDates.ts` now owns every conversion, and
`npm run test:tz` re-runs the client suite under `America/New_York` — because
the development zone is `Asia/Kolkata`, which is east of UTC, where this bug is
invisible.

---

## 🟡 13. The Reports tabs were rearranged

Overview now pairs the calorie trend with the goal-vs-actual averages, and the
Goals tab shows a new per-day table instead of a second copy of the same chart.
The `daily` array was already being fetched and thrown away.

Two smaller judgement calls came with it, both reversible:

- The **macro bar chart is no longer hidden** behind the "needs two days of
  data" gate. A bar chart of one day claims nothing about a trajectory, so
  there was nothing dishonest to guard against — only a line chart needs that.
- The **calorie target is drawn per day**, stepping when a goal changes, instead
  of as a flat line at today's goal. Against the seeded data a range crossing
  2026-08-02 now shows 2200 then 2400; it previously showed 2400 throughout,
  including for days when the target was really 2200.

---

## 🟢 10. Auth failures now use the error envelope

`middleware/auth.ts` previously replied `{ "error": "Authentication required" }`
directly. It now calls `next(new UnauthorizedError())`, so a 401 has the same
shape and a machine-readable `code` like every other error. The client's 401
handling reads the status, not the body, so nothing breaks.

---

## 🟢 11. Legacy Mongo routes are mounted conditionally

During the migration window the Mongo-backed routes are registered only when
`MONGODB_URI` is set. Without it the server still boots and `/health` works, so
Phase 0 is verifiable with no MongoDB anywhere. The conditional and its imports
are deleted in Phase 2.
