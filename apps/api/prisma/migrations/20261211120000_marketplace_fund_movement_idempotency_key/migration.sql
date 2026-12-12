-- Idempotence de journalisation des mouvements escrow (MarketplaceFundMovement).
--
-- Pourquoi une colonne de clé et pas UNIQUE(transactionId, kind) :
-- HOLD peut légitimement apparaître plusieurs fois pour une même transaction
-- (avance + solde d'une vente à crédit, relance après paiement échoué).
-- Seuls RELEASE_TO_SELLER / REFUND_BUYER / COMMISSION / ADDITIONAL_CHARGE
-- sont uniques par transaction (ou par commande composition) ; l'application
-- renseigne la clé pour ces lignes (+ HOLD par référence prestataire).
--
-- Sans risque sur les données existantes : la colonne est nullable, les lignes
-- historiques restent NULL et Postgres n'applique pas l'unicité entre NULL.
-- Aucun pré-nettoyage requis pour appliquer cette migration.
--
-- Diagnostic facultatif (lecture seule) AVANT/APRÈS déploiement — doublons
-- historiques de mouvements censés être uniques (à revoir manuellement, la
-- migration ne les modifie pas) :
--
--   SELECT "transactionId", "compositionOrderId", "kind",
--          COUNT(*) AS n, SUM("amount") AS total
--   FROM "MarketplaceFundMovement"
--   WHERE "kind" IN ('RELEASE_TO_SELLER', 'REFUND_BUYER', 'COMMISSION', 'ADDITIONAL_CHARGE')
--   GROUP BY "transactionId", "compositionOrderId", "kind"
--   HAVING COUNT(*) > 1;

ALTER TABLE "MarketplaceFundMovement"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "MarketplaceFundMovement_idempotencyKey_key"
  ON "MarketplaceFundMovement"("idempotencyKey");
