-- Hand-written. Drizzle has no schema builder for EXCLUDE constraints, so this
-- cannot be generated -- and it must live in its own file, because regenerating
-- 0000 would discard anything appended to it.
--
-- Guarantee: for one user, at most one goal applies on any given day.
--
-- Without this, two overlapping goals make "the target in force on 12 March"
-- ambiguous, and the goal-vs-actual report silently picks whichever row the
-- planner returned first. Enforcing it in the database means no code path --
-- a service, a seed script, a future chat tool -- can create the ambiguity.
--
-- btree_gist is required to mix the equality operator on user_id with the
-- overlap operator on the range in a single GiST index.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "health_goals"
  ADD CONSTRAINT "health_goals_no_overlap"
  EXCLUDE USING gist (
    "user_id" WITH =,
    daterange("start_date", COALESCE("end_date", 'infinity'::date), '[]') WITH &&
  );
