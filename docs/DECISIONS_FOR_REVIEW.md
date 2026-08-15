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

## 🟡 4. Phase 2/3 boundary — the Postgres cutover must be atomic

Discovered while sequencing Phase 0. The plan had Phase 2 migrate food entries
and Phase 3 migrate goals, but `reportService` reads entries *and* goals
together. Splitting the cutover across two phases leaves the reports screen
broken in between, which violates the plan's own "runnable at every phase
boundary" rule.

**Decided:** Phase 2 moves *all* data access to Postgres in one step (entries,
goals, auth, chat history) with a behaviour-preserving port of the report
queries. Phase 3 then hardens goals and auth, and Phase 4 rewrites the reports
for correctness. Same total work, no broken window.

The plan has not been rewritten for this yet — it happens at the start of Phase 2.

---

## 🟢 5. Project name settled on "Healthify AI"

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
