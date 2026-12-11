-- =============================================================================
-- Règles d'intégrité non exprimables dans le schéma Prisma.
-- Prisma n'introspecte ni les CHECK ni les déclencheurs : ils ne créent pas de
-- dérive de schéma. Toute modification passe par une nouvelle migration.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Unicité avec NULLS NOT DISTINCT (PostgreSQL >= 15)
--    Sans cela, deux attributions globales identiques (competition_id NULL)
--    seraient considérées comme distinctes.
-- -----------------------------------------------------------------------------
DROP INDEX "user_roles_user_id_role_id_competition_id_arena_id_key";
CREATE UNIQUE INDEX "user_roles_user_id_role_id_competition_id_arena_id_key"
  ON "user_roles" ("user_id", "role_id", "competition_id", "arena_id") NULLS NOT DISTINCT;

DROP INDEX "registrations_competition_id_athlete_id_category_id_key";
CREATE UNIQUE INDEX "registrations_competition_id_athlete_id_category_id_key"
  ON "registrations" ("competition_id", "athlete_id", "category_id") NULLS NOT DISTINCT;

-- -----------------------------------------------------------------------------
-- 2. Contraintes CHECK
-- -----------------------------------------------------------------------------
ALTER TABLE "user_roles"
  ADD CONSTRAINT "user_roles_arena_requires_competition"
  CHECK ("arena_id" IS NULL OR "competition_id" IS NOT NULL);

ALTER TABLE "competitions"
  ADD CONSTRAINT "competitions_dates_check" CHECK ("end_date" >= "start_date");

ALTER TABLE "age_categories"
  ADD CONSTRAINT "age_categories_bounds_check"
  CHECK ("min_age" IS NULL OR "max_age" IS NULL OR "min_age" <= "max_age"),
  ADD CONSTRAINT "age_categories_owner_check"
  CHECK ("competition_id" IS NOT NULL OR "rule_version_id" IS NOT NULL);

ALTER TABLE "weight_categories"
  ADD CONSTRAINT "weight_categories_bounds_check"
  CHECK ("min_weight_kg" IS NULL OR "max_weight_kg" IS NULL OR "min_weight_kg" < "max_weight_kg"),
  ADD CONSTRAINT "weight_categories_positive_check"
  CHECK (("min_weight_kg" IS NULL OR "min_weight_kg" >= 0) AND ("max_weight_kg" IS NULL OR "max_weight_kg" > 0)),
  ADD CONSTRAINT "weight_categories_owner_check"
  CHECK ("competition_id" IS NOT NULL OR "rule_version_id" IS NOT NULL);

ALTER TABLE "registrations"
  ADD CONSTRAINT "registrations_fee_check" CHECK ("fee_amount_cents" IS NULL OR "fee_amount_cents" >= 0),
  ADD CONSTRAINT "registrations_declared_weight_check" CHECK ("declared_weight_kg" IS NULL OR "declared_weight_kg" > 0);

ALTER TABLE "weigh_ins"
  ADD CONSTRAINT "weigh_ins_weight_check" CHECK ("measured_weight_kg" > 0),
  ADD CONSTRAINT "weigh_ins_attempt_check" CHECK ("attempt_number" >= 1);

ALTER TABLE "arenas"
  ADD CONSTRAINT "arenas_number_check" CHECK ("number" >= 1);

ALTER TABLE "matches"
  ADD CONSTRAINT "matches_timing_check"
  CHECK ("rounds_count" >= 1 AND "round_duration_sec" > 0 AND "rest_duration_sec" >= 0),
  ADD CONSTRAINT "matches_distinct_corners_check"
  CHECK ("red_registration_id" IS NULL OR "blue_registration_id" IS NULL OR "red_registration_id" <> "blue_registration_id"),
  ADD CONSTRAINT "matches_number_check" CHECK ("number" >= 1);

ALTER TABLE "match_rounds"
  ADD CONSTRAINT "match_rounds_number_check" CHECK ("round_number" >= 1),
  ADD CONSTRAINT "match_rounds_elapsed_check" CHECK ("elapsed_ms" >= 0);

ALTER TABLE "taolu_performances"
  ADD CONSTRAINT "taolu_performances_order_check" CHECK ("order" >= 1 AND "phase" >= 1);

ALTER TABLE "pairing_sessions"
  ADD CONSTRAINT "pairing_sessions_uses_check" CHECK ("max_uses" >= 1 AND "use_count" >= 0 AND "use_count" <= "max_uses");

ALTER TABLE "result_revisions"
  ADD CONSTRAINT "result_revisions_revision_check" CHECK ("revision" >= 1);

-- -----------------------------------------------------------------------------
-- 3. Tables en ajout seul : journal d'audit et historique des résultats
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION wcp_forbid_modification() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'La table % est en ajout seul : % interdit', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_append_only"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION wcp_forbid_modification();

CREATE TRIGGER "result_revisions_append_only"
  BEFORE UPDATE OR DELETE ON "result_revisions"
  FOR EACH ROW EXECUTE FUNCTION wcp_forbid_modification();

-- -----------------------------------------------------------------------------
-- 4. Une version de règlement validée est immuable.
--    Seule transition permise : VALIDATED -> RETIRED. Suppression : brouillons
--    uniquement.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION wcp_protect_rule_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status::text <> 'DRAFT' THEN
      RAISE EXCEPTION 'Version de règlement % : suppression interdite (statut %)', OLD.id, OLD.status
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status::text IN ('VALIDATED', 'RETIRED') THEN
    IF NEW.config IS DISTINCT FROM OLD.config
       OR NEW.version IS DISTINCT FROM OLD.version
       OR NEW.rule_set_id IS DISTINCT FROM OLD.rule_set_id
       OR NEW.source_title IS DISTINCT FROM OLD.source_title
       OR NEW.source_edition IS DISTINCT FROM OLD.source_edition
       OR NEW.source_reference IS DISTINCT FROM OLD.source_reference
       OR NEW.effective_from IS DISTINCT FROM OLD.effective_from
       OR NEW.checksum IS DISTINCT FROM OLD.checksum
       OR NEW.validated_at IS DISTINCT FROM OLD.validated_at THEN
      RAISE EXCEPTION 'Version de règlement % validée : contenu non modifiable', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF NOT (NEW.status = OLD.status OR (OLD.status::text = 'VALIDATED' AND NEW.status::text = 'RETIRED')) THEN
      RAISE EXCEPTION 'Version de règlement % : transition % -> % interdite', OLD.id, OLD.status, NEW.status
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "rule_versions_protect"
  BEFORE UPDATE OR DELETE ON "rule_versions"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_rule_version();

-- -----------------------------------------------------------------------------
-- 5. Un résultat validé ou publié ne peut pas être supprimé.
--    Les corrections passent par un changement de statut tracé (result_revisions
--    + audit_logs), jamais par une suppression.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION wcp_protect_validated_result() RETURNS trigger AS $$
BEGIN
  IF OLD.status::text IN ('VALIDATED', 'PUBLISHED') THEN
    RAISE EXCEPTION '% % : un résultat validé ne peut pas être supprimé', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "matches_protect_validated"
  BEFORE DELETE ON "matches"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_validated_result();

CREATE TRIGGER "taolu_performances_protect_validated"
  BEFORE DELETE ON "taolu_performances"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_validated_result();

-- -----------------------------------------------------------------------------
-- 6. Cohérence : une aire (ou une catégorie) référencée doit appartenir à la
--    même compétition que la ligne qui la référence.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION wcp_check_arena_competition() RETURNS trigger AS $$
DECLARE
  arena_competition uuid;
BEGIN
  IF NEW.arena_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT competition_id INTO arena_competition FROM arenas WHERE id = NEW.arena_id;
  IF arena_competition IS NOT NULL AND NEW.competition_id IS DISTINCT FROM arena_competition THEN
    RAISE EXCEPTION '%: l''aire % n''appartient pas à la compétition %', TG_TABLE_NAME, NEW.arena_id, NEW.competition_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION wcp_check_category_competition() RETURNS trigger AS $$
DECLARE
  category_competition uuid;
BEGIN
  IF NEW.category_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT competition_id INTO category_competition FROM categories WHERE id = NEW.category_id;
  IF category_competition IS NOT NULL AND NEW.competition_id IS DISTINCT FROM category_competition THEN
    RAISE EXCEPTION '%: la catégorie % n''appartient pas à la compétition %', TG_TABLE_NAME, NEW.category_id, NEW.competition_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "user_roles_arena_competition" BEFORE INSERT OR UPDATE ON "user_roles"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();
CREATE TRIGGER "judge_assignments_arena_competition" BEFORE INSERT OR UPDATE ON "judge_assignments"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();
CREATE TRIGGER "matches_arena_competition" BEFORE INSERT OR UPDATE ON "matches"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();
CREATE TRIGGER "taolu_performances_arena_competition" BEFORE INSERT OR UPDATE ON "taolu_performances"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();
CREATE TRIGGER "devices_arena_competition" BEFORE INSERT OR UPDATE ON "devices"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();
CREATE TRIGGER "pairing_sessions_arena_competition" BEFORE INSERT OR UPDATE ON "pairing_sessions"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();
CREATE TRIGGER "public_display_settings_arena_competition" BEFORE INSERT OR UPDATE ON "public_display_settings"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_arena_competition();

CREATE TRIGGER "registrations_category_competition" BEFORE INSERT OR UPDATE ON "registrations"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_competition();
CREATE TRIGGER "matches_category_competition" BEFORE INSERT OR UPDATE ON "matches"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_competition();
CREATE TRIGGER "taolu_performances_category_competition" BEFORE INSERT OR UPDATE ON "taolu_performances"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_competition();
CREATE TRIGGER "brackets_category_competition" BEFORE INSERT OR UPDATE ON "brackets"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_competition();
CREATE TRIGGER "judge_assignments_category_competition" BEFORE INSERT OR UPDATE ON "judge_assignments"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_competition();
CREATE TRIGGER "rankings_category_competition" BEFORE INSERT OR UPDATE ON "rankings"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_competition();
