-- CreateEnum
CREATE TYPE "StartOrderMethod" AS ENUM ('DRAW', 'BIB', 'MANUAL');

-- AlterEnum
ALTER TYPE "OfficialFunction" ADD VALUE 'TAOLU_HEAD_JUDGE';

-- AlterTable
ALTER TABLE "arena_assignments" ADD COLUMN     "panel_group" VARCHAR(40);

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "start_order_at" TIMESTAMPTZ(3),
ADD COLUMN     "start_order_by_id" UUID,
ADD COLUMN     "start_order_method" "StartOrderMethod",
ADD COLUMN     "start_order_seed" VARCHAR(64);

-- AlterTable
ALTER TABLE "deductions" ADD COLUMN     "cancelled_by_id" UUID,
ADD COLUMN     "client_event_id" UUID;

-- AlterTable
ALTER TABLE "judge_scores" ADD COLUMN     "author_user_id" UUID NOT NULL,
ADD COLUMN     "review_reason" VARCHAR(500),
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "reviewed_by_id" UUID,
ALTER COLUMN "judge_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rankings" ADD COLUMN     "published_by_id" UUID;

-- AlterTable
ALTER TABLE "taolu_performances" ADD COLUMN     "officials" JSONB,
ADD COLUMN     "sequence" INTEGER,
ADD COLUMN     "status_reason" VARCHAR(500);

-- CreateIndex
CREATE UNIQUE INDEX "deductions_client_event_id_key" ON "deductions"("client_event_id");

-- CreateIndex
CREATE INDEX "taolu_performances_arena_id_sequence_idx" ON "taolu_performances"("arena_id", "sequence");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_start_order_by_id_fkey" FOREIGN KEY ("start_order_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deductions" ADD CONSTRAINT "deductions_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rankings" ADD CONSTRAINT "rankings_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =============================================================================
-- Règles d'intégrité de la phase 4 (Taolu)
-- =============================================================================

-- 1. Sièges : un seul juge par siège, par fonction et par groupe de juges sur une aire.
DROP INDEX IF EXISTS "arena_assignments_seat_key";
CREATE UNIQUE INDEX "arena_assignments_seat_key"
  ON "arena_assignments"("arena_id", "function", COALESCE("panel_group", ''), "seat_number") WHERE "seat_number" IS NOT NULL;

ALTER TABLE "taolu_performances"
  ADD CONSTRAINT "taolu_performances_sequence_check" CHECK ("sequence" IS NULL OR "sequence" >= 1);

ALTER TABLE "judge_scores"
  ADD CONSTRAINT "judge_scores_seat_check" CHECK ("seat_number" IS NULL OR "seat_number" >= 1),
  ADD CONSTRAINT "judge_scores_score_check" CHECK ("score" IS NULL OR "score" >= 0);

-- Une seule note en vigueur par siège et par passage (les notes remplacées ou
-- refusées restent dans l'historique).
CREATE UNIQUE INDEX "judge_scores_active_seat_key"
  ON "judge_scores"("performance_id", "panel_group", "seat_number")
  WHERE "status" IN ('SUBMITTED', 'ACCEPTED');

ALTER TABLE "deductions"
  ADD CONSTRAINT "deductions_value_check" CHECK ("value" >= 0);

-- 2. Une note de juge n'est jamais supprimée ni réécrite : seuls son statut
--    (vers remplacée, refusée ou acceptée) et le motif du refus peuvent changer.
CREATE OR REPLACE FUNCTION wcp_protect_judge_score() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'judge_scores % : une note de juge ne peut pas être supprimée', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.performance_id IS DISTINCT FROM OLD.performance_id
     OR NEW.panel_group IS DISTINCT FROM OLD.panel_group
     OR NEW.seat_number IS DISTINCT FROM OLD.seat_number
     OR NEW.score IS DISTINCT FROM OLD.score
     OR NEW.client_event_id IS DISTINCT FROM OLD.client_event_id
     OR NEW.author_user_id IS DISTINCT FROM OLD.author_user_id
     OR NEW.judge_id IS DISTINCT FROM OLD.judge_id
     OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
     OR NEW.received_at IS DISTINCT FROM OLD.received_at
     OR NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id THEN
    RAISE EXCEPTION 'judge_scores % : seul le statut d''une note peut changer', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status::text IN ('SUPERSEDED', 'REJECTED') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'judge_scores % : une note remplacée ou refusée ne change plus de statut', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "judge_scores_protect"
  BEFORE UPDATE OR DELETE ON "judge_scores"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_judge_score();

-- Les composantes d'une note font partie de la note : ajout seul.
CREATE TRIGGER "score_components_append_only"
  BEFORE UPDATE OR DELETE ON "score_components"
  FOR EACH ROW EXECUTE FUNCTION wcp_forbid_modification();

-- 3. Une déduction n'est jamais supprimée : elle peut seulement être annulée, une fois.
CREATE OR REPLACE FUNCTION wcp_protect_deduction() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'deductions % : une déduction ne peut pas être supprimée', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.performance_id IS DISTINCT FROM OLD.performance_id
     OR NEW.judge_score_id IS DISTINCT FROM OLD.judge_score_id
     OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.value IS DISTINCT FROM OLD.value
     OR NEW.applied_by_id IS DISTINCT FROM OLD.applied_by_id
     OR NEW.applied_at IS DISTINCT FROM OLD.applied_at
     OR NEW.client_event_id IS DISTINCT FROM OLD.client_event_id
     OR (OLD.cancelled_at IS NOT NULL AND (NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at OR NEW.cancelled_by_id IS DISTINCT FROM OLD.cancelled_by_id)) THEN
    RAISE EXCEPTION 'deductions % : une déduction peut seulement être annulée, une fois', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "deductions_protect"
  BEFORE UPDATE OR DELETE ON "deductions"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_deduction();

-- 4. Un classement publié est un historique : chaque publication ajoute une
--    nouvelle version, aucune ligne n'est modifiée ni supprimée.
CREATE TRIGGER "rankings_append_only"
  BEFORE UPDATE OR DELETE ON "rankings"
  FOR EACH ROW EXECUTE FUNCTION wcp_forbid_modification();

-- 5. Compétition archivée : passages, notes et déductions en lecture seule.
CREATE TRIGGER "taolu_performances_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "taolu_performances"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "rankings_archived_readonly" BEFORE INSERT ON "rankings"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();

CREATE OR REPLACE FUNCTION wcp_protect_archived_via_performance() RETURNS trigger AS $$
DECLARE
  target uuid;
BEGIN
  SELECT competition_id INTO target FROM taolu_performances
    WHERE id = (CASE WHEN TG_OP = 'DELETE' THEN OLD.performance_id ELSE NEW.performance_id END);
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

CREATE TRIGGER "judge_scores_archived_readonly" BEFORE INSERT OR UPDATE ON "judge_scores"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_via_performance();
CREATE TRIGGER "deductions_archived_readonly" BEFORE INSERT OR UPDATE ON "deductions"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_via_performance();
