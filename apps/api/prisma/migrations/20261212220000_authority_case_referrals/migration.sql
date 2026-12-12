-- Signalements aux directions départementales des services vétérinaires.

DO $$ BEGIN
  CREATE TYPE "AuthorityReferralStatus" AS ENUM ('open', 'acknowledged', 'closed');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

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
