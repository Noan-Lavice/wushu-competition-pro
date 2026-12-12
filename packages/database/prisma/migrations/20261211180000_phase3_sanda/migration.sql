-- AlterTable
ALTER TABLE "arena_assignments" ADD COLUMN     "seat_number" INTEGER;

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "clock_state" JSONB,
ADD COLUMN     "decision_reason" VARCHAR(500),
ADD COLUMN     "ended_at" TIMESTAMPTZ(3),
ADD COLUMN     "is_third_place" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "loser_next_match_corner" "Corner",
ADD COLUMN     "loser_next_match_id" UUID,
ADD COLUMN     "officials" JSONB,
ADD COLUMN     "result_details" JSONB,
ADD COLUMN     "started_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "score_events" ADD COLUMN     "judge_seat" INTEGER;

-- CreateTable
CREATE TABLE "match_clock_events" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "action" VARCHAR(30) NOT NULL,
    "round_number" INTEGER NOT NULL,
    "elapsed_ms" INTEGER NOT NULL,
    "reason" VARCHAR(200),
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_clock_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_clock_events_match_id_created_at_idx" ON "match_clock_events"("match_id", "created_at");

-- CreateIndex
CREATE INDEX "matches_arena_id_sequence_idx" ON "matches"("arena_id", "sequence");

-- CreateIndex
CREATE INDEX "matches_bracket_id_idx" ON "matches"("bracket_id");

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_loser_next_match_id_fkey" FOREIGN KEY ("loser_next_match_id") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_clock_events" ADD CONSTRAINT "match_clock_events_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_clock_events" ADD CONSTRAINT "match_clock_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =============================================================================
-- Règles d'intégrité de la phase 3 (Sanda)
-- =============================================================================

-- 1. Sièges des juges : numéros positifs, un seul officiel par siège et par aire.
ALTER TABLE "arena_assignments"
  ADD CONSTRAINT "arena_assignments_seat_check" CHECK ("seat_number" IS NULL OR "seat_number" >= 1);
CREATE UNIQUE INDEX "arena_assignments_seat_key"
  ON "arena_assignments"("arena_id", "function", "seat_number") WHERE "seat_number" IS NOT NULL;
CREATE UNIQUE INDEX "arena_assignments_arena_id_user_id_function_key"
  ON "arena_assignments"("arena_id", "user_id", "function");

ALTER TABLE "score_events"
  ADD CONSTRAINT "score_events_judge_seat_check" CHECK ("judge_seat" IS NULL OR "judge_seat" >= 1),
  ADD CONSTRAINT "score_events_round_check" CHECK ("round_number" IS NULL OR "round_number" >= 1);

ALTER TABLE "matches"
  ADD CONSTRAINT "matches_progression_check"
  CHECK (("next_match_id" IS NULL OR "next_match_id" <> "id") AND ("loser_next_match_id" IS NULL OR "loser_next_match_id" <> "id"));

ALTER TABLE "match_clock_events"
  ADD CONSTRAINT "match_clock_events_values_check" CHECK ("round_number" >= 1 AND "elapsed_ms" >= 0);

-- 2. La chronologie du chronomètre est en ajout seul.
CREATE TRIGGER "match_clock_events_append_only"
  BEFORE UPDATE OR DELETE ON "match_clock_events"
  FOR EACH ROW EXECUTE FUNCTION wcp_forbid_modification();

-- 3. Un événement de combat n'est jamais supprimé ni réécrit : seuls son statut
--    (validation, refus, annulation) et le motif peuvent changer.
CREATE OR REPLACE FUNCTION wcp_protect_score_event() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'score_events % : un événement de combat ne peut pas être supprimé', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.match_id IS DISTINCT FROM OLD.match_id
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.corner IS DISTINCT FROM OLD.corner
     OR NEW.value IS DISTINCT FROM OLD.value
     OR NEW.round_number IS DISTINCT FROM OLD.round_number
     OR NEW.judge_seat IS DISTINCT FROM OLD.judge_seat
     OR NEW.client_event_id IS DISTINCT FROM OLD.client_event_id
     OR NEW.author_user_id IS DISTINCT FROM OLD.author_user_id
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
     OR NEW.clock_ms IS DISTINCT FROM OLD.clock_ms THEN
    RAISE EXCEPTION 'score_events % : seul le statut d''un événement peut changer', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "score_events_protect"
  BEFORE UPDATE OR DELETE ON "score_events"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_score_event();

-- 4. Compétition archivée : tableaux, combats et leurs événements en lecture seule.
CREATE TRIGGER "brackets_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "brackets"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "matches_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "matches"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();

CREATE OR REPLACE FUNCTION wcp_protect_archived_via_parent() RETURNS trigger AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'bracket_entries' THEN
    SELECT competition_id INTO target FROM brackets
      WHERE id = (CASE WHEN TG_OP = 'DELETE' THEN OLD.bracket_id ELSE NEW.bracket_id END);
  ELSE
    SELECT competition_id INTO target FROM matches
      WHERE id = (CASE WHEN TG_OP = 'DELETE' THEN OLD.match_id ELSE NEW.match_id END);
  END IF;
  IF target IS NOT NULL AND EXISTS (SELECT 1 FROM competitions WHERE id = target AND status::text = 'ARCHIVED') THEN
    RAISE EXCEPTION 'Compétition % archivée : % interdit sur %', target, TG_OP, TG_TABLE_NAME
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "bracket_entries_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "bracket_entries"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_via_parent();
CREATE TRIGGER "score_events_archived_readonly" BEFORE INSERT OR UPDATE ON "score_events"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_via_parent();
CREATE TRIGGER "match_rounds_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "match_rounds"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_via_parent();
CREATE TRIGGER "match_clock_events_archived_readonly" BEFORE INSERT ON "match_clock_events"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_via_parent();
