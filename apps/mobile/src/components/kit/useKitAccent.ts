import { useMemo } from "react";
import { useOptionalSession } from "../../context/SessionContext";
import { roleAccents, roleKeyForProfileType, semantic } from "../../theme/tokens";

export type KitAccent = {
  accent: string;
  accentSoft: string;
  accentStrong: string;
  onAccent: string;
};

/**
 * Accent du profil actif (producteur par défaut, ou hors session).
 * Seule couleur qui change d'un profil à l'autre dans le kit.
 */
export function useKitAccent(override?: Partial<KitAccent>): KitAccent {
  const session = useOptionalSession();
  const type = session?.authMe?.activeProfile?.type;
  return useMemo(() => {
    const a = type ? roleAccents[roleKeyForProfileType(type)] : null;
    return {
      accent: override?.accent ?? a?.accent ?? semantic.accent,
      accentSoft: override?.accentSoft ?? a?.accentSoft ?? semantic.accentSoft,
      accentStrong: override?.accentStrong ?? a?.accentStrong ?? semantic.accentStrong,
      onAccent: override?.onAccent ?? a?.onAccent ?? semantic.onAccent
    };
  }, [type, override?.accent, override?.accentSoft, override?.accentStrong, override?.onAccent]);
}
