# Personal Calorie Tracker — Multiphase Implementation Plan

## 1. Objective

Build a polished, assessment-quality full-stack **Personal Calorie Tracker** that satisfies all mandatory requirements from the assignment while demonstrating strong engineering judgment, clean architecture, validation, testing, documentation, and thoughtful UX.

The project should be **better than a basic CRUD submission**, but it should **not be overengineered into a production-scale platform**.

### Success criteria

The final submission should demonstrate:

- Clean separation between frontend and backend.
- API-first communication between frontend and backend.
- Persistent storage for users, goals, and food entries.
- Pagination for all list APIs.
- Goal management.
- Meal logging and editing.
- Date-range and meal-type filtering.
- Nutrition reports and charts.
- AI-powered nutrition extraction from images.
- Clear error handling and input validation.
- Modular, readable code.
- A high-quality README and setup experience.
- Selected bonus functionality only after mandatory features are complete.

---

# 2. Scope

## Mandatory features

1. **Goal Setting**
   - Daily calorie target.
   - Protein target.
   - Carbohydrate target.
   - Fat target.
   - Weight goal.

2. **Meal Entry**
   - Breakfast.
   - Lunch.
   - Dinner.
   - Snacks.
   - Food name.
   - Quantity.
   - Nutritional values.
   - Calories.
   - Macronutrients.
   - Micronutrients.

3. **Time-Range Listing**
   - List food entries.
   - Filter by date range.
   - Filter by meal type.
   - Paginated API results.

4. **Nutrition Reports & Graphs**
   - Weekly calorie trend.
   - Macronutrient breakdown.
   - Micronutrient summary.
   - Goal vs. actual comparison.

5. **AI-Powered Calorie Extraction**
   - Upload nutrition-label image or food image.
   - Extract/estimate nutrition through an AI vision model.
   - Pre-fill form fields.
   - Require user review before persistence.

## Bonus priorities

### P1 — Multi-user support
Implement after mandatory functionality is stable.

### P2 — Conversational chat
Implement after authentication and core services are complete.

### P3 — PDF bulk import
Only implement if all higher-priority functionality is complete and polished.

---

# 3. Architecture

Use a **modular monolith**.

```text
┌──────────────────────────────────────────┐
│              Next.js Frontend            │
│                                          │
│ Dashboard / Meals / Goals / Reports / AI │
└───────────────────┬──────────────────────┘
                    │
                    │ REST API
                    ▼
┌──────────────────────────────────────────┐
│               FastAPI Backend            │
│                                          │
│ API Routes                               │
│      ↓                                   │
│ Service Layer                            │
│      ↓                  ↓                │
│ Repository Layer      AI Provider        │
│      ↓                  ↓                │
│ PostgreSQL          Vision-capable LLM   │
└──────────────────────────────────────────┘
```

## Architectural rules

- Frontend never connects directly to PostgreSQL.
- Frontend communicates with backend exclusively through APIs.
- API routes should stay thin.
- Business logic belongs in services.
- Database operations belong in repositories.
- AI provider logic stays behind an adapter/service.
- Report calculations belong on the backend.
- AI-generated data must be validated before being returned to the frontend.
- AI-extracted nutrition must not be automatically persisted.

---

# 4. Technology Stack

## Frontend

- Next.js
- TypeScript
- Tailwind CSS
- shadcn/ui
- TanStack Query
- React Hook Form
- Zod
- Recharts

## Backend

- FastAPI
- Python
- Pydantic
- SQLAlchemy
- Alembic

## Database

- PostgreSQL

## AI

Use a **vision-capable multimodal LLM API** behind an internal provider interface.

Example abstraction:

```python
class NutritionVisionProvider:
    async def extract_nutrition(self, image: bytes) -> NutritionExtraction:
        ...
```

This keeps the application independent from a specific vendor/model and makes replacement easy.

## Development / Quality

- Docker Compose for PostgreSQL
- Pytest
- Ruff
- mypy or pyright where practical
- ESLint
- Prettier

---

# 5. Proposed Repository Structure

```text
personal-calorie-tracker/
│
├── frontend/
│   ├── app/
│   ├── components/
│   ├── features/
│   │   ├── meals/
│   │   ├── goals/
│   │   ├── reports/
│   │   └── ai/
│   ├── hooks/
│   ├── lib/
│   ├── schemas/
│   └── types/
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── ai/
│   │   ├── db/
│   │   └── core/
│   │
│   ├── migrations/
│   └── tests/
│
├── docker-compose.yml
├── .env.example
├── README.md
└── Makefile
```

---

# 6. Core Data Model

## User

```text
id
name
email
password_hash
created_at
updated_at
```

Authentication-related fields are required only once multi-user support is implemented.

---

## HealthGoal

```text
id
user_id

daily_calories
protein_g
carbs_g
fat_g
target_weight_kg

created_at
updated_at
```

One active health-goal record per user is sufficient for the assessment.

---

## FoodEntry

```text
id
user_id

food_name
meal_type

quantity
unit

calories
protein_g
carbs_g
fat_g

micronutrients JSONB

consumed_at
source
ai_confidence

created_at
updated_at
```

### Meal type

```text
BREAKFAST
LUNCH
DINNER
SNACK
```

### Entry source

```text
MANUAL
AI_IMAGE
PDF_IMPORT
CHAT
```

### Example micronutrient JSON

```json
{
  "vitamin_c_mg": 12,
  "calcium_mg": 120,
  "iron_mg": 2.5,
  "sodium_mg": 340
}
```

JSONB is deliberately chosen to avoid unnecessary schema complexity for micronutrients.

---

# 7. API Contract

Base path:

```text
/api/v1
```

## Health

```http
GET /health
```

---

## Food entries

```http
POST   /food-entries
GET    /food-entries
GET    /food-entries/{id}
PATCH  /food-entries/{id}
DELETE /food-entries/{id}
```

### Listing parameters

```text
from
to
meal_type
page
page_size
```

Example:

```http
GET /api/v1/food-entries?from=2026-08-01&to=2026-08-07&meal_type=BREAKFAST&page=1&page_size=20
```

Example paginated response:

```json
{
  "items": [],
  "page": 1,
  "page_size": 20,
  "total": 73,
  "total_pages": 4
}
```

---

## Goals

```http
GET /goals
PUT /goals
```

---

## Reports

```http
GET /reports/summary
GET /reports/calories
GET /reports/macros
GET /reports/micros
GET /reports/goals
```

Common query parameters:

```text
from
to
```

---

## AI nutrition extraction

```http
POST /ai/extract-nutrition
```

Response:

```json
{
  "food_name": "Grilled chicken with rice",
  "quantity": 1,
  "unit": "plate",
  "calories": 620,
  "protein_g": 48,
  "carbs_g": 65,
  "fat_g": 17,
  "micronutrients": {},
  "confidence": 0.76
}
```

This endpoint returns a **draft only**.

Persistence happens through the normal food-entry endpoint after user confirmation.

---

# 8. Standard Error Contract

Use one consistent application error shape.

```json
{
  "error": {
    "code": "INVALID_DATE_RANGE",
    "message": "Start date must be before end date"
  }
}
```

Examples:

```text
VALIDATION_ERROR
INVALID_DATE_RANGE
ENTRY_NOT_FOUND
INVALID_IMAGE_TYPE
IMAGE_TOO_LARGE
AI_EXTRACTION_FAILED
UNAUTHORIZED
FORBIDDEN
```

---

# 9. Implementation Phases

---

## Phase 0 — Project Foundation

### Goal

Create a clean project skeleton and prove frontend, backend, and database connectivity before implementing business features.

### Backend

- Initialize FastAPI.
- Add `/health`.
- Configure application settings.
- Configure SQLAlchemy.
- Configure PostgreSQL connection.
- Configure Alembic.
- Add global exception handling.
- Add CORS configuration.
- Add structured application logging.

### Frontend

- Initialize Next.js + TypeScript.
- Configure Tailwind.
- Add shadcn/ui.
- Configure TanStack Query.
- Create base API client.
- Create application shell.
- Add global error/loading states.

### Infrastructure

- Add Docker Compose for PostgreSQL.
- Add `.env.example`.
- Add Makefile or equivalent scripts.

### Acceptance criteria

- `docker compose up` starts PostgreSQL.
- FastAPI starts successfully.
- Next.js starts successfully.
- Frontend can call `GET /health`.
- Alembic migrations execute successfully.
- No secrets are committed.

---

## Phase 1 — Database & Domain Model

### Goal

Implement the persistent domain foundation.

### Tasks

Create:

- `User`
- `HealthGoal`
- `FoodEntry`

Add:

- SQLAlchemy models.
- Pydantic request/response schemas.
- Enums for meal type and source.
- Timestamps.
- Database indexes where helpful.

Recommended indexes:

```text
food_entries(user_id, consumed_at)
food_entries(user_id, meal_type, consumed_at)
```

### Seed data

Create an optional development seed command with:

- Example goals.
- One week of meal entries.
- Different meal types.
- Sample micronutrients.

### Acceptance criteria

- Fresh database can be created entirely through migrations.
- Development seed works.
- Records persist across backend restarts.
- Models remain small and understandable.

---

## Phase 2 — Meal CRUD, Filtering & Pagination

### Goal

Complete the primary food-logging workflow.

### Backend

Implement:

```http
POST   /food-entries
GET    /food-entries
GET    /food-entries/{id}
PATCH  /food-entries/{id}
DELETE /food-entries/{id}
```

Implement filters:

- Date from.
- Date to.
- Meal type.

Implement pagination:

- `page`
- `page_size`
- `total`
- `total_pages`

### Validation

Reject:

- Negative calories.
- Negative quantities.
- Negative macro values.
- Unsupported meal type.
- Invalid dates.
- `from > to`.
- Excessive `page_size`.

Recommended maximum:

```text
page_size <= 100
```

### Frontend

Build:

- Meal-history page.
- Add-meal form.
- Edit-meal flow.
- Delete confirmation.
- Date filters.
- Meal-type filter.
- Pagination UI.
- Empty state.
- Loading state.
- Error state.

### Acceptance criteria

A user can:

1. Add a meal.
2. Edit it.
3. Delete it.
4. Filter entries by date.
5. Filter entries by meal type.
6. Navigate paginated results.

---

## Phase 3 — Goal Management

### Goal

Implement personal nutrition goals.

### Backend

Implement:

```http
GET /goals
PUT /goals
```

Validate:

- Calories > 0.
- Protein >= 0.
- Carbs >= 0.
- Fat >= 0.
- Weight target > 0.

### Frontend

Create Goals page containing:

```text
Daily Calories
Protein
Carbohydrates
Fat
Target Weight
```

Add:

- Form validation.
- Save feedback.
- API error handling.
- Existing-value prefill.

### Acceptance criteria

- Goals persist in PostgreSQL.
- Existing goals reload correctly.
- Invalid values are rejected by both frontend and backend.

---

## Phase 4 — Dashboard

### Goal

Create the primary application experience.

### Dashboard cards

Display:

- Calories consumed today.
- Daily calorie target.
- Protein progress.
- Carbohydrate progress.
- Fat progress.
- Today’s meals.
- Remaining calorie allowance.

### Backend

Add:

```http
GET /reports/summary
```

Prefer one dashboard-summary request rather than several unnecessary requests.

### Frontend

Create:

- Daily progress cards.
- Goal progress bars.
- Recent/today meals.
- Quick "Add Meal" action.
- Empty-state experience for new users.

### Acceptance criteria

After logging a meal:

- Dashboard data updates.
- Daily calorie total changes.
- Macro progress changes.
- Meal appears in today's entries.

---

## Phase 5 — Reports & Graphs

### Goal

Satisfy all nutrition visualization requirements.

### Backend reports

#### Weekly calories

Return:

```json
[
  {
    "date": "2026-08-10",
    "calories": 2135,
    "goal": 2400
  }
]
```

#### Macronutrients

Return aggregated:

```text
protein
carbs
fat
```

by day or selected date range.

#### Micronutrients

Aggregate available micronutrient fields from `JSONB`.

#### Goal comparison

Return:

```text
actual
target
percentage
```

for:

- Calories.
- Protein.
- Carbs.
- Fat.

### Frontend

Use Recharts.

Recommended visualizations:

- Line chart: weekly calories.
- Bar/stacked bar chart: macros.
- Progress bars: goal vs actual.
- Compact list/table: micronutrients.

### UX requirements

- Tooltips.
- Human-readable units.
- Empty states.
- Date-range selection.
- No misleading charts when insufficient data exists.

### Acceptance criteria

All four report types required by the assignment are visible and driven by backend data.

---

## Phase 6 — AI Image Nutrition Extraction

### Goal

Implement the assignment's AI-powered image workflow safely and cleanly.

### Flow

```text
User uploads image
        ↓
Frontend validates file
        ↓
POST /ai/extract-nutrition
        ↓
Backend validates file
        ↓
Vision-capable LLM API
        ↓
Structured JSON response
        ↓
Pydantic validation
        ↓
Editable frontend preview
        ↓
User reviews/changes
        ↓
POST /food-entries
```

### Supported use cases

1. Nutrition label.
2. Plate/meal image.

### Important distinction

#### Nutrition label

Treat printed values as extraction.

#### Plate image

Treat nutrition as an estimate.

The UI should clearly communicate uncertainty.

Example:

```text
AI-estimated nutrition — review before saving.
```

### AI provider design

Create:

```text
ai/
├── provider.py
├── nutrition_extractor.py
└── prompts.py
```

The rest of the application should depend on an internal interface rather than directly depending on a vendor SDK.

### Structured output schema

```text
food_name
quantity
unit
calories
protein_g
carbs_g
fat_g
micronutrients
confidence
```

### Validation

Reject:

- Unsupported file format.
- Excessive file size.
- Empty images.
- Invalid model output.
- Negative nutrition values.

### Failure handling

Possible UX:

```text
"We couldn't reliably extract nutrition from this image.
You can retry or enter the information manually."
```

### Critical rule

**Never automatically persist AI-generated nutrition.**

The user must review and explicitly save it.

### Acceptance criteria

- User can upload an image.
- Backend sends it to the configured AI provider.
- Structured nutrition comes back.
- Output passes Pydantic validation.
- Form is prefilled.
- User can edit every field.
- Entry is created only after confirmation.
- AI failures do not break manual meal entry.

---

## Phase 7 — Quality, Testing & Edge Cases

### Goal

Turn a functional project into a strong assessment submission.

## Backend tests

Minimum high-value tests:

- Create food entry.
- Invalid nutrition rejected.
- Date filtering works.
- Meal-type filtering works.
- Pagination works.
- Goal update works.
- Weekly calorie aggregation works.
- Macro aggregation works.
- Invalid AI output is rejected.
- Image validation works.

## Frontend tests

Focus on critical behavior:

- Add-meal validation.
- Goal form validation.
- History filter behavior.
- Loading state.
- API error state.

## Optional E2E happy path

```text
Open application
→ set goals
→ add breakfast
→ dashboard updates
→ report reflects entry
```

### Additional quality work

Review:

- Naming.
- Dead code.
- Component size.
- Function size.
- Error messages.
- Loading states.
- Empty states.
- Responsive layout.
- Accessibility labels.
- Keyboard usage.
- Form validation.

### Acceptance criteria

- Core backend behavior is covered.
- Important errors are handled intentionally.
- No obvious broken state exists.
- UI remains usable on common mobile/desktop widths.

---

## Phase 8 — Multi-User Support (Bonus)

### Goal

Add authentication and private user data.

### Backend

Implement:

```http
POST /auth/register
POST /auth/login
GET  /auth/me
```

Use:

- Secure password hashing.
- JWT access tokens.

### Authorization rule

Every user-specific query must be scoped by authenticated user ID.

Example:

```sql
WHERE user_id = current_user.id
```

Never trust a frontend-provided `user_id`.

### Migration impact

Ensure:

- Food entries belong to users.
- Goals belong to users.

### Frontend

Create:

- Login page.
- Registration page.
- Auth state handling.
- Protected routes.
- Logout.

### Required security test

```text
User A cannot retrieve, update, or delete User B's food entry.
```

### Acceptance criteria

Two users can maintain completely independent data.

---

## Phase 9 — Conversational Nutrition Assistant (Bonus)

### Goal

Allow natural-language interaction without duplicating application logic.

### Principle

The chat system must call the **same service layer** used by REST APIs.

```text
REST Route ─────┐
                ├── FoodService
Chat Tool ──────┘
```

### Supported tools

Keep the tool surface intentionally small.

```text
create_food_entry
list_food_entries
get_goals
update_goals
get_weekly_summary
```

### Example

User:

```text
I had two eggs and toast for breakfast.
```

Assistant:

1. Extracts structured fields.
2. Calls `create_food_entry`.
3. Confirms what was logged.

Another example:

```text
How did I do this week?
```

Assistant:

1. Calls `get_weekly_summary`.
2. Explains result conversationally.

### Restrictions

Do not add:

- Vector database.
- RAG.
- Multi-agent system.
- Long-term AI memory.
- Separate duplicate business logic.

None are required by the assignment.

### Acceptance criteria

Chat can:

- Log a meal.
- Query meal history.
- Read goals.
- Update goals.
- Return a weekly summary.

---

## Phase 10 — PDF Bulk Import (Optional Bonus)

### Priority

Implement only after Phases 0–9 are stable.

### Goal

Import tabular nutrition history from a PDF.

### Flow

```text
Upload PDF
     ↓
Validate PDF
     ↓
Extract tabular rows
     ↓
Normalize columns
     ↓
Validate entries
     ↓
Preview import
     ↓
User confirms
     ↓
Bulk insert
```

### Important rule

Do not silently import malformed rows.

Return:

```text
valid rows
invalid rows
validation reason
```

### Acceptance criteria

- Supported PDF is parsed.
- Import preview is shown.
- Invalid rows are visible.
- Only confirmed valid rows are persisted.

---

# 10. Frontend Page Plan

Keep the page count intentionally small.

## `/dashboard`

Contains:

- Today's calorie progress.
- Macro goals.
- Recent meals.
- Weekly calorie chart.
- Add-meal CTA.

## `/meals`

Contains:

- Date-range filter.
- Meal-type filter.
- Paginated meal list.
- Edit/delete actions.

## `/goals`

Contains health-goal form.

## `/reports`

Tabs:

```text
Calories
Macros
Micronutrients
Goals
```

## Add Meal Modal / Drawer

Modes:

```text
Manual
AI Image
```

Avoid creating a separate page unless UX requires it.

## `/chat`

Bonus-only conversational interface.

---

# 11. UI Quality Standard

The application should feel like a small real product rather than a generated CRUD dashboard.

Use:

- Consistent spacing.
- Clear typography.
- Strong empty states.
- Skeleton/loading states.
- Toast notifications for mutations.
- Clear destructive-action confirmation.
- Responsive design.
- Accessible form labels.
- Reasonable contrast.
- Consistent chart formatting.

Avoid:

- Excessive animations.
- Heavy gradients everywhere.
- Huge hero sections.
- Dashboard clutter.
- Unnecessary nested navigation.
- Fake metrics.

---

# 12. Engineering Rules

## Clean code

- Meaningful names.
- Small functions.
- Avoid premature abstractions.
- Avoid duplicated business logic.

## Modularity

Keep these responsibilities separate:

```text
Route
Service
Repository
Schema
Model
AI provider
```

## Documentation

README must include:

- Project overview.
- Architecture.
- Technology stack.
- Setup instructions.
- Environment variables.
- Database migration instructions.
- How to run frontend.
- How to run backend.
- How to run tests.
- AI provider setup.
- Assumptions.
- Tradeoffs.
- Known limitations.
- Bonus features implemented.

## Error handling

Handle:

- Database errors.
- Validation errors.
- Missing records.
- Invalid date ranges.
- Authentication errors.
- Invalid images.
- AI provider failures.
- AI parsing failures.

## Comments

Use comments only when explaining:

- Non-obvious business logic.
- Architectural decisions.
- Complex SQL/report aggregation.
- AI output handling.

Do not comment obvious code.

---

# 13. Explicit Non-Goals

Do not add these unless a real requirement emerges:

```text
Microservices
Kubernetes
Kafka
Celery
Redis caching
Vector database
RAG
Multi-agent orchestration
Custom ML model training
Separate analytics database
Complex RBAC
Dedicated image-storage infrastructure
GraphQL
Event sourcing
CQRS
```

They add implementation cost without materially improving this assessment.

---

# 14. Suggested Build Order

Follow this order strictly:

```text
Phase 0  Foundation
   ↓
Phase 1  Database & Domain
   ↓
Phase 2  Meal CRUD / Filters / Pagination
   ↓
Phase 3  Goals
   ↓
Phase 4  Dashboard
   ↓
Phase 5  Reports
   ↓
Phase 6  AI Image Extraction
   ↓
Phase 7  Testing / UX / Documentation
   ↓
──────── Mandatory submission-ready point ────────
   ↓
Phase 8  Multi-user
   ↓
Phase 9  Conversational Chat
   ↓
Phase 10 PDF Import (only if time remains)
```

Do not begin bonus work until mandatory features work end-to-end.

---

# 15. Definition of Done — Mandatory Submission

The project is submission-ready when all of the following are true:

- [ ] Frontend and backend are separate applications.
- [ ] Frontend communicates with backend only through APIs.
- [ ] PostgreSQL persists food entries.
- [ ] PostgreSQL persists goals.
- [ ] Food entries support Breakfast, Lunch, Dinner, and Snacks.
- [ ] Food entry includes quantity.
- [ ] Food entry includes calories.
- [ ] Food entry includes macros.
- [ ] Food entry supports micronutrients.
- [ ] Food entries can be created.
- [ ] Food entries can be edited.
- [ ] Food entries can be deleted.
- [ ] Food entries can be filtered by date.
- [ ] Food entries can be filtered by meal type.
- [ ] Food-entry listing API is paginated.
- [ ] Goal settings persist.
- [ ] Weekly calorie chart works.
- [ ] Macro report works.
- [ ] Micronutrient summary works.
- [ ] Goal-vs-actual visualization works.
- [ ] User can upload a food/nutrition-label image.
- [ ] AI returns structured nutritional information.
- [ ] AI result pre-fills the meal form.
- [ ] AI result can be edited.
- [ ] AI result is not persisted without confirmation.
- [ ] Invalid input is handled cleanly.
- [ ] API errors have a consistent format.
- [ ] Core backend tests pass.
- [ ] Frontend has loading states.
- [ ] Frontend has empty states.
- [ ] Frontend has error states.
- [ ] `.env.example` exists.
- [ ] Database migrations work from scratch.
- [ ] README contains full setup instructions.
- [ ] README documents assumptions and tradeoffs.
- [ ] No secrets are committed.

---

# 16. Definition of Done — Better-Side Submission

After all mandatory items are complete:

- [ ] Authentication works.
- [ ] Users cannot access another user's records.
- [ ] Dashboard is visually polished.
- [ ] Responsive layout is acceptable.
- [ ] One end-to-end happy-path test exists.
- [ ] AI extraction has clear confidence/estimate UX.
- [ ] Chat uses existing application services rather than duplicate logic.
- [ ] Chat supports the core assignment actions.
- [ ] Codebase has no obvious unused abstractions.
- [ ] README includes architecture and key design decisions.
- [ ] Demo/seed data is available for reviewers.

Optional:

- [ ] PDF import works.

---

# 17. Reviewer-Focused Design Decisions

These decisions should be explicitly mentioned in the README or architecture notes.

## Modular monolith over microservices

Reason:

The product scope does not justify distributed infrastructure. A modular monolith is easier to review, run, test, and maintain.

## PostgreSQL over document-only storage

Reason:

The application requires filtering, user ownership, date ranges, aggregation, and reporting. Relational storage is a strong fit.

## JSONB for micronutrients

Reason:

Micronutrient attributes are flexible and numerous. JSONB avoids unnecessary table complexity while maintaining persistence and query capability.

## Backend-owned report aggregation

Reason:

Business calculations remain consistent across dashboard, reports, and future chat tools.

## AI as a provider adapter

Reason:

External model choice can change without forcing changes throughout the application.

## Human confirmation before AI persistence

Reason:

Vision-based food estimation can be uncertain. AI should assist data entry rather than silently create authoritative nutrition records.

## Shared service layer for REST and chat

Reason:

The conversational bonus should be another interface to the same application, not a second implementation of business logic.

---

# 18. Final Target

The ideal submission is:

```text
Polished UI
+
Clean REST API
+
Well-designed PostgreSQL schema
+
Correct filtering/pagination
+
Useful nutrition charts
+
Thoughtful AI image extraction
+
Strong validation/error handling
+
Focused tests
+
Excellent README
+
Multi-user bonus
+
Small, well-designed chat bonus
```

The goal is not maximum feature count.

The goal is to make the reviewer think:

> "This candidate understands how to scope, structure, implement, validate, and present a complete software system."
