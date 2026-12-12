-- Miroir Supabase de la migration Prisma
-- apps/api/prisma/migrations/20261212220000_authority_case_referrals
-- (source de vérité : Prisma, appliquée par `prisma migrate deploy` au déploiement).
--
-- No-op si les tables sont absentes (Supabase Preview cold replay).

DO $$
BEGIN
  IF to_regclass('public."Farm"') IS NULL
     OR to_regclass('public."InstitutionConsoleUser"') IS NULL THEN
    RAISE NOTICE 'Farm ou InstitutionConsoleUser absent — skip (preview cold replay)';
    RETURN;
  END IF;

  BEGIN
    CREATE TYPE "AuthorityReferralStatus" AS ENUM ('open', 'acknowledged', 'closed');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "authorityShareConsentAt" TIMESTAMP(3);
  ALTER TABLE "Farm" ADD COLUMN IF NOT EXISTS "authorityShareConsentByUserId" TEXT;

  ALTER TABLE "InstitutionConsoleUser" ADD COLUMN IF NOT EXISTS "departmentCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
  ALTER TABLE "InstitutionConsoleUser" ADD COLUMN IF NOT EXISTS "receivesCaseReferrals" BOOLEAN NOT NULL DEFAULT false;

  CREATE TABLE IF NOT EXISTS "AuthorityCaseReferral" (
    "id" TEXT NOT NULL,
    "healthRecordId" TEXT NOT NULL,
    "farmId" TEXT NOT NULL,
    "departmentCode" TEXT,
    "diseaseCode" TEXT NOT NULL,
    "nominative" BOOLEAN NOT NULL,
    "status" "AuthorityReferralStatus" NOT NULL DEFAULT 'open',
    "recipientsCount" INTEGER NOT NULL DEFAULT 0,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedByUserId" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AuthorityCaseReferral_pkey" PRIMARY KEY ("id")
  );

  CREATE UNIQUE INDEX IF NOT EXISTS "AuthorityCaseReferral_healthRecordId_key" ON "AuthorityCaseReferral"("healthRecordId");
  CREATE INDEX IF NOT EXISTS "AuthorityCaseReferral_departmentCode_status_idx" ON "AuthorityCaseReferral"("departmentCode", "status");
  CREATE INDEX IF NOT EXISTS "AuthorityCaseReferral_farmId_idx" ON "AuthorityCaseReferral"("farmId");
  CREATE INDEX IF NOT EXISTS "AuthorityCaseReferral_status_createdAt_idx" ON "AuthorityCaseReferral"("status", "createdAt");
END $$;
