-- Recours acheteur sur impayé déclaré (vente à crédit marketplace).
-- Colonnes nullable uniquement : aucun impact sur les lignes existantes.

DO $$ BEGIN
  CREATE TYPE "MarketplaceCreditDefaultReview" AS ENUM ('upheld', 'overturned');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "MarketplaceCreditArbitration"
  ADD COLUMN IF NOT EXISTS "contestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "contestReason" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reviewedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewOutcome" "MarketplaceCreditDefaultReview",
  ADD COLUMN IF NOT EXISTS "reviewNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "liftedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastReminderAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "MarketplaceCreditArbitration_buyerUserId_resolution_idx"
  ON "MarketplaceCreditArbitration"("buyerUserId", "resolution");
