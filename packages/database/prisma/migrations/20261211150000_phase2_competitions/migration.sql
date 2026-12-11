-- =============================================================================
-- Phase 2 : compétitions, catégories, inscriptions, pesées.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Codes de catégories uniques dans une compétition
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX "age_categories_competition_id_code_key" ON "age_categories"("competition_id", "code");

-- La catégorie d'âge d'un poids est facultative : NULLS NOT DISTINCT évite deux
-- « -60 kg » sans catégorie d'âge dans la même compétition.
CREATE UNIQUE INDEX "weight_categories_competition_id_age_category_id_code_key"
  ON "weight_categories"("competition_id", "age_category_id", "code") NULLS NOT DISTINCT;

-- -----------------------------------------------------------------------------
-- 2. Un dossard appartient à un seul athlète dans une compétition
--    (un athlète inscrit dans plusieurs catégories garde le même dossard).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION wcp_check_bib_number() RETURNS trigger AS $$
BEGIN
  IF NEW.bib_number IS NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM registrations
    WHERE competition_id = NEW.competition_id
      AND bib_number = NEW.bib_number
      AND athlete_id <> NEW.athlete_id
  ) THEN
    RAISE EXCEPTION 'Dossard % déjà attribué à un autre athlète dans cette compétition', NEW.bib_number
      USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "registrations_bib_number" BEFORE INSERT OR UPDATE OF "bib_number", "athlete_id" ON "registrations"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_bib_number();

CREATE INDEX "registrations_competition_id_bib_number_idx" ON "registrations"("competition_id", "bib_number");

-- -----------------------------------------------------------------------------
-- 3. Cohérence des rattachements
-- -----------------------------------------------------------------------------
-- Les catégories d'âge et de poids d'une catégorie appartiennent à la même
-- compétition.
CREATE OR REPLACE FUNCTION wcp_check_category_refs() RETURNS trigger AS $$
DECLARE
  ref_competition uuid;
BEGIN
  IF NEW.age_category_id IS NOT NULL THEN
    SELECT competition_id INTO ref_competition FROM age_categories WHERE id = NEW.age_category_id;
    IF ref_competition IS DISTINCT FROM NEW.competition_id THEN
      RAISE EXCEPTION '%: la catégorie d''âge % n''appartient pas à la compétition %', TG_TABLE_NAME, NEW.age_category_id, NEW.competition_id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  -- Conditions imbriquées : PL/pgSQL n'évalue pas « AND » en court-circuit et
  -- weight_categories n'a pas de colonne weight_category_id.
  IF TG_TABLE_NAME = 'categories' THEN
    IF NEW.weight_category_id IS NOT NULL THEN
      SELECT competition_id INTO ref_competition FROM weight_categories WHERE id = NEW.weight_category_id;
      IF ref_competition IS DISTINCT FROM NEW.competition_id THEN
        RAISE EXCEPTION 'categories: la catégorie de poids % n''appartient pas à la compétition %', NEW.weight_category_id, NEW.competition_id
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "categories_refs_competition" BEFORE INSERT OR UPDATE ON "categories"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_refs();
CREATE TRIGGER "weight_categories_refs_competition" BEFORE INSERT OR UPDATE ON "weight_categories"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_category_refs();

-- Une pesée concerne l'athlète et la compétition de son inscription.
CREATE OR REPLACE FUNCTION wcp_check_weigh_in_registration() RETURNS trigger AS $$
DECLARE
  reg registrations%ROWTYPE;
BEGIN
  SELECT * INTO reg FROM registrations WHERE id = NEW.registration_id;
  IF reg.competition_id IS DISTINCT FROM NEW.competition_id OR reg.athlete_id IS DISTINCT FROM NEW.athlete_id THEN
    RAISE EXCEPTION 'weigh_ins: la pesée ne correspond pas à l''inscription %', NEW.registration_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "weigh_ins_registration" BEFORE INSERT ON "weigh_ins"
  FOR EACH ROW EXECUTE FUNCTION wcp_check_weigh_in_registration();

-- -----------------------------------------------------------------------------
-- 4. Une pesée est une mesure officielle : jamais modifiée ni supprimée.
--    Une erreur se corrige par une nouvelle pesée (tentative suivante).
-- -----------------------------------------------------------------------------
CREATE TRIGGER "weigh_ins_append_only"
  BEFORE UPDATE OR DELETE ON "weigh_ins"
  FOR EACH ROW EXECUTE FUNCTION wcp_forbid_modification();

-- -----------------------------------------------------------------------------
-- 5. Une compétition archivée est en lecture seule, ainsi que tout ce qui
--    lui appartient.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION wcp_protect_archived_competition() RETURNS trigger AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'competitions' THEN
    IF OLD.status::text = 'ARCHIVED' THEN
      RAISE EXCEPTION 'Compétition % archivée : modification interdite', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    target := OLD.competition_id;
  ELSE
    target := NEW.competition_id;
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

CREATE TRIGGER "competitions_archived_readonly" BEFORE UPDATE OR DELETE ON "competitions"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "arenas_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "arenas"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "age_categories_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "age_categories"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "weight_categories_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "weight_categories"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "categories_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "categories"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "registrations_archived_readonly" BEFORE INSERT OR UPDATE OR DELETE ON "registrations"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
CREATE TRIGGER "weigh_ins_archived_readonly" BEFORE INSERT ON "weigh_ins"
  FOR EACH ROW EXECUTE FUNCTION wcp_protect_archived_competition();
