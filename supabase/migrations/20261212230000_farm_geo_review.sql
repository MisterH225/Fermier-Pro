-- Miroir Supabase de la migration Prisma
-- apps/api/prisma/migrations/20261212230000_farm_geo_review
-- (source de vérité : Prisma, appliquée par `prisma migrate deploy` au déploiement).
--
-- No-op si les tables sont absentes (Supabase Preview cold replay).

DO $$
BEGIN
  IF to_regclass('public."Farm"') IS NULL THEN
    RAISE NOTICE 'Farm absent — skip (preview cold replay)';
  ELSE
    ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "geoMatchMethod" TEXT;
    ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "statedDepartmentCode" TEXT;
    ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "geoConflict" BOOLEAN NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS "Farm_geoConflict_idx" ON "Farm"("geoConflict");
  END IF;

  IF to_regclass('public."AdminRegionRef"') IS NULL THEN
    RAISE NOTICE 'AdminRegionRef absent — skip (preview cold replay)';
    RETURN;
  END IF;

  INSERT INTO "AdminRegionRef" ("code", "name", "level", "parentCode")
  VALUES
    ('CI-D-AB', 'Abidjan', 'district', NULL),
    ('CI-D-YM', 'Yamoussoukro', 'district', NULL)
  ON CONFLICT ("code") DO NOTHING;

  UPDATE "AdminRegionRef" SET "parentCode" = 'CI-D-AB'
    WHERE "code" = 'CI-R-AB' AND "level" = 'region';
  UPDATE "AdminRegionRef" SET "parentCode" = 'CI-D-YM'
    WHERE "code" = 'CI-R-YM' AND "level" = 'region';
END $$;
