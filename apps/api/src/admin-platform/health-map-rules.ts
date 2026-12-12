import type { HealthMapGranularity } from "./health-map-geo.helper";
import { findDisease } from "../farm-health/disease-catalogue";
import { normalizeDiagnosis } from "./region-stats-p28.util";

/**
 * Règles de fiabilité de la carte sanitaire (audit déc. 2026).
 *
 * La carte agrège des suspicions déclarées par les éleveurs (texte libre,
 * sans confirmation vétérinaire ni labo). Ces règles évitent de présenter
 * ces déclarations comme des foyers avérés, surtout hors de la plateforme.
 */

/**
 * Au-delà de ce délai sans clôture, une suspicion « active » n'est plus
 * comptée comme active : l'éleveur a très probablement oublié de la clore.
 */
export const HEALTH_MAP_STALE_ACTIVE_DAYS = 60;

/**
 * Granularités autorisées en vue agrégée (institutions, ministères).
 * Secteur (grille ~110 m) et ville permettent de retrouver une ferme.
 */
const AGGREGATED_GRANULARITIES: ReadonlySet<HealthMapGranularity> = new Set([
  "department",
  "country"
]);

export function granularityForAggregatedView(
  requested: HealthMapGranularity
): HealthMapGranularity {
  return AGGREGATED_GRANULARITIES.has(requested) ? requested : "department";
}

export function staleActiveCutoff(now: Date = new Date()): Date {
  return new Date(
    now.getTime() - HEALTH_MAP_STALE_ACTIVE_DAYS * 24 * 60 * 60 * 1000
  );
}

/** Suspicion comptée comme active : statut actif ET déclarée récemment. */
export function isCountedAsActive(
  caseStatusIsActive: boolean,
  occurredAt: Date,
  staleSince: Date
): boolean {
  return caseStatusIsActive && occurredAt >= staleSince;
}

/** Suspicion restée « active » trop longtemps (à faire clore par l'éleveur). */
export function isStaleActive(
  caseStatusIsActive: boolean,
  occurredAt: Date,
  staleSince: Date
): boolean {
  return caseStatusIsActive && occurredAt < staleSince;
}

export type HealthMapAlertCandidateInput = {
  id: string;
  label: string;
  level: HealthMapGranularity;
  farmsInAlertWindow: number;
  casesInAlertWindow: number;
  topDiseases: Array<{ name: string; count: number }>;
};

export type HealthMapAlertCandidate = HealthMapAlertCandidateInput & {
  threshold: number;
  alertPeriodDays: number;
};

/**
 * Zones qui méritent un examen par un superadmin.
 * Le seuil porte sur le nombre de FERMES distinctes (pas de dossiers) :
 * une seule ferme qui saisit 5 animaux malades ne fait pas une épizootie.
 * Aucune alerte n'est créée ni diffusée automatiquement.
 */
export function selectAlertCandidates(
  zones: HealthMapAlertCandidateInput[],
  settings: { alertCaseThreshold: number; alertPeriodDays: number }
): HealthMapAlertCandidate[] {
  if (settings.alertCaseThreshold <= 0) {
    return [];
  }
  return zones
    .filter(
      (z) =>
        z.level === "department" || z.level === "sector" || z.level === "city"
    )
    .filter((z) => z.farmsInAlertWindow >= settings.alertCaseThreshold)
    .map((z) => ({
      ...z,
      threshold: settings.alertCaseThreshold,
      alertPeriodDays: settings.alertPeriodDays
    }));
}

/**
 * Part des fermes suivies touchées dans une zone, pour 100 fermes.
 * `null` quand la zone ne compte aucune ferme suivie (pas de dénominateur).
 */
export function affectedFarmsPer100(
  farmsAffected: number,
  farmsMonitored: number
): number | null {
  if (farmsMonitored <= 0) {
    return null;
  }
  return Math.round((farmsAffected / farmsMonitored) * 1000) / 10;
}

type DiseaseFilterInput = {
  diagnosis?: string | null;
  suspectedDiseaseCode?: string | null;
  confirmedDiseaseCode?: string | null;
} | null | undefined;

/**
 * Filtre maladie de la carte : par code catalogue (suspecté ou confirmé), ou
 * par libellé libre historique normalisé.
 */
export function matchesDiseaseFilter(
  disease: DiseaseFilterInput,
  filter: string,
  normalizedFilter: string | null
): boolean {
  const f = filter.trim();
  if (!f) {
    return true;
  }
  if (findDisease(f)) {
    return (
      disease?.confirmedDiseaseCode === f ||
      disease?.suspectedDiseaseCode === f
    );
  }
  return (
    normalizedFilter != null &&
    normalizeDiagnosis(disease?.diagnosis) === normalizedFilter
  );
}
