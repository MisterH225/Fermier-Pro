-- Confirmation vétérinaire des cas de maladie (carte sanitaire).
--
-- Un cas déclaré par l'éleveur reste une suspicion tant qu'un vétérinaire ne
-- l'a pas confirmé ou infirmé. Seuls les cas confirmés peuvent être présentés
-- comme des cas à une institution.
--
-- Sans risque sur les données existantes : colonnes nullables, statut par
-- défaut « suspected » pour les lignes historiques (ce qu'elles sont).

DO $$ BEGIN
  CREATE TYPE "DiseaseConfirmationStatus" AS ENUM ('suspected', 'confirmed', 'ruled_out');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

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
