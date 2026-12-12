-- Rattachement des fermes : méthode, commune saisie, conflit point / commune.
ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "geoMatchMethod" TEXT;
ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "statedDepartmentCode" TEXT;
ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "geoConflict" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "Farm_geoConflict_idx" ON "Farm"("geoConflict");

-- Référentiel : les districts autonomes d'Abidjan et de Yamoussoukro partageaient
-- leur code (CI-AB, CI-YM) avec le département du même nom. Le département a
-- écrasé le district au seed : les régions Abidjan et Yamoussoukro n'avaient plus
-- de district parent. On crée des codes de district distincts.
INSERT INTO "AdminRegionRef" ("code", "name", "level", "parentCode")
VALUES
  ('CI-D-AB', 'Abidjan', 'district', NULL),
  ('CI-D-YM', 'Yamoussoukro', 'district', NULL)
ON CONFLICT ("code") DO NOTHING;

UPDATE "AdminRegionRef" SET "parentCode" = 'CI-D-AB'
  WHERE "code" = 'CI-R-AB' AND "level" = 'region';
UPDATE "AdminRegionRef" SET "parentCode" = 'CI-D-YM'
  WHERE "code" = 'CI-R-YM' AND "level" = 'region';
