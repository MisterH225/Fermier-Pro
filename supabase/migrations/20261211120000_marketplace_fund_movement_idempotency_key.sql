-- Miroir Supabase de la migration Prisma
-- apps/api/prisma/migrations/20261211120000_marketplace_fund_movement_idempotency_key
-- (source de vérité : Prisma, appliquée par `prisma migrate deploy` au déploiement).
--
-- Colonne nullable + index unique : lignes historiques = NULL, aucun conflit
-- possible (Postgres n'applique pas l'unicité entre NULL). Voir la migration
-- Prisma pour la requête de diagnostic des doublons historiques (lecture seule).
--
-- No-op si la table est absente (Supabase Preview cold replay).

DO $$
BEGIN
  IF to_regclass('public."MarketplaceFundMovement"') IS NULL THEN
    RAISE NOTICE 'MarketplaceFundMovement absent — skip (preview cold replay)';
    RETURN;
  END IF;

  ALTER TABLE "MarketplaceFundMovement"
    ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

  CREATE UNIQUE INDEX IF NOT EXISTS "MarketplaceFundMovement_idempotencyKey_key"
    ON "MarketplaceFundMovement"("idempotencyKey");
END $$;
