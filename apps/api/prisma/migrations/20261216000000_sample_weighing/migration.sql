-- Pesée échantillon : moyenne de quelques porcs appliquée à la bande.
-- Colonnes ajoutées, aucune donnée existante modifiée.
ALTER TABLE "AnimalWeight" ADD COLUMN IF NOT EXISTS "sampleSize" INTEGER;
ALTER TABLE "FarmAlertSettings" ADD COLUMN IF NOT EXISTS "sampleWeighingReminderDays" INTEGER DEFAULT 30;
