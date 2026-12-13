-- Phase 6 : suivi de plusieurs aires et écrans publics.

-- AlterTable : heure de début prévue du programme d'une aire.
ALTER TABLE "arenas" ADD COLUMN     "planned_start_at" TIMESTAMPTZ(3);

-- AlterTable : écrans publics (jeton, suivi, auteur).
ALTER TABLE "public_display_settings" ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "last_ip" VARCHAR(64),
ADD COLUMN     "last_seen_at" TIMESTAMPTZ(3),
ADD COLUMN     "token_created_at" TIMESTAMPTZ(3);

-- AddForeignKey
ALTER TABLE "public_display_settings" ADD CONSTRAINT "public_display_settings_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Un écran d'aire (Sanda ou Taolu) doit désigner une aire de la même compétition ;
-- l'écran général n'en désigne pas.
ALTER TABLE "public_display_settings" ADD CONSTRAINT "public_display_settings_arena_mode_check"
  CHECK (("mode" = 'GENERAL' AND "arena_id" IS NULL) OR ("mode" <> 'GENERAL'));
