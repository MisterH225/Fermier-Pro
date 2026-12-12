-- Miroir Supabase de la migration Prisma
-- apps/api/prisma/migrations/20261212200000_disease_case_confirmation
-- (source de vérité : Prisma, appliquée par `prisma migrate deploy` au déploiement).
--
-- Colonnes nullables + statut par défaut « suspected » : aucune donnée
-- existante modifiée autrement que par la valeur par défaut.
--
-- No-op si la table est absente (Supabase Preview cold replay).

DO $$
BEGIN
  IF to_regclass('public."HealthDiseaseDetail"') IS NULL THEN
    RAISE NOTICE 'HealthDiseaseDetail absent — skip (preview cold replay)';
    RETURN;
  END IF;

  BEGIN
    CREATE TYPE "DiseaseConfirmationStatus" AS ENUM ('suspected', 'confirmed', 'ruled_out');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  ALTER TABLE "HealthDiseaseDetail"
    ADD COLUMN IF NOT EXISTS "suspectedDiseaseCode" TEXT,
    ADD COLUMN IF NOT EXISTS "confirmationStatus" "DiseaseConfirmationStatus" NOT NULL DEFAULT 'suspected',
    ADD COLUMN IF NOT EXISTS "confirmedDiseaseCode" TEXT,
    ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "confirmedByUserId" TEXT,
    ADD COLUMN IF NOT EXISTS "confirmationSource" TEXT,
    ADD COLUMN IF NOT EXISTS "confirmationNote" TEXT;

  CREATE INDEX IF NOT EXISTS "HealthDiseaseDetail_confirmationStatus_idx"
    ON "HealthDiseaseDetail"("confirmationStatus");
END $$;
