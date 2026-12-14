-- Cloisonnement des notifications par profil : chaque notification porte le
-- profil destinataire. Colonne vide pour les lignes existantes (classées à la
-- lecture par leur `type`). Aucune donnée modifiée.
ALTER TABLE "UserNotification" ADD COLUMN IF NOT EXISTS "profileType" "ProfileType";
CREATE INDEX IF NOT EXISTS "UserNotification_userId_profileType_isRead_idx"
  ON "UserNotification"("userId", "profileType", "isRead");
