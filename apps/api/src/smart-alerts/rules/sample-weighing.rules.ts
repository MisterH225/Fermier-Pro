import type { PrismaClient } from "@prisma/client";
import { SmartAlertModule, SmartAlertPriority } from "@prisma/client";
import type { ComputedSmartAlert } from "../smart-alerts.types";

const MS_DAY = 86_400_000;
export const DEFAULT_SAMPLE_WEIGHING_REMINDER_DAYS = 30;
export const SAMPLE_WEIGHING_RULE_KEY = "cheptel-sample-weighing-due";

const MONTHS = [
  "Jan",
  "Fev",
  "Mar",
  "Avr",
  "Mai",
  "Jun",
  "Jul",
  "Aou",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];

export type SampleWeighingAnimal = {
  id: string;
  productionCategory: string | null;
  birthDate: Date | null;
  entryDate: Date | null;
  createdAt: Date;
  lastWeighedAt: Date | null;
  batch: { id: string; name: string; lastWeighedAt: Date | null } | null;
};

export type SampleWeighingDueGroup = {
  key: string;
  name: string;
  headcount: number;
  /** Dernière pesée (réelle ou échantillon), null si jamais pesée. */
  lastWeighedAt: Date | null;
};

function monthLabel(d: Date): { key: string; label: string } {
  return {
    key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
    label: `${MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear()}`
  };
}

function maxDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * Bandes à peser : bandes confirmées, et sujets hors bande regroupés comme les
 * « bandes détectées » (catégorie + génération). Une bande est due quand sa
 * dernière pesée (ou, à défaut, l'arrivée la plus récente) date de `days` jours
 * ou plus. Une bande détectée de moins de 2 sujets est ignorée.
 */
export function findSampleWeighingDueGroups(
  animals: SampleWeighingAnimal[],
  now: Date,
  days: number
): SampleWeighingDueGroup[] {
  if (!(days > 0)) {
    return [];
  }
  type Acc = {
    key: string;
    name: string;
    confirmed: boolean;
    headcount: number;
    lastWeighedAt: Date | null;
    latestArrival: Date | null;
  };
  const groups = new Map<string, Acc>();
  for (const a of animals) {
    let key: string;
    let name: string;
    let confirmed = false;
    if (a.batch) {
      key = `batch:${a.batch.id}`;
      name = a.batch.name;
      confirmed = true;
    } else {
      const cat = a.productionCategory === "fattening" ? "Eng" : "Dem";
      const ref = a.birthDate ?? a.entryDate;
      const g = ref ? monthLabel(ref) : null;
      key = `detected:${a.productionCategory ?? "?"}:${g?.key ?? "unknown"}`;
      name = g ? `Bande ${cat}-${g.label}` : `Bande ${cat}`;
    }
    const acc: Acc = groups.get(key) ?? {
      key,
      name,
      confirmed,
      headcount: 0,
      lastWeighedAt: a.batch?.lastWeighedAt ?? null,
      latestArrival: null
    };
    acc.headcount += 1;
    acc.lastWeighedAt = maxDate(acc.lastWeighedAt, a.lastWeighedAt);
    acc.latestArrival = maxDate(acc.latestArrival, a.entryDate ?? a.createdAt);
    groups.set(key, acc);
  }

  const limit = now.getTime() - days * MS_DAY;
  const due: SampleWeighingDueGroup[] = [];
  for (const g of groups.values()) {
    if (!g.confirmed && g.headcount < 2) {
      continue;
    }
    const reference = g.lastWeighedAt ?? g.latestArrival;
    if (!reference || reference.getTime() > limit) {
      continue;
    }
    due.push({
      key: g.key,
      name: g.name,
      headcount: g.headcount,
      lastWeighedAt: g.lastWeighedAt
    });
  }
  // Les bandes pesées le plus anciennement (ou jamais) d'abord.
  return due.sort(
    (x, y) => (x.lastWeighedAt?.getTime() ?? 0) - (y.lastWeighedAt?.getTime() ?? 0)
  );
}

/** Une seule alerte par ferme : pas d'empilement de rappels. */
export function buildSampleWeighingAlert(
  farmId: string,
  due: SampleWeighingDueGroup[],
  days: number
): ComputedSmartAlert | null {
  if (due.length === 0) {
    return null;
  }
  const shown = due.slice(0, 3).map((g) => g.name);
  const more = due.length > 3 ? ` et ${due.length - 3} autre(s)` : "";
  const count = due.length === 1 ? "1 bande" : `${due.length} bandes`;
  return {
    ruleKey: SAMPLE_WEIGHING_RULE_KEY,
    module: SmartAlertModule.cheptel,
    priority: SmartAlertPriority.info,
    title: "Pesée échantillon à faire",
    message: `${count} sans pesée depuis ${days} jours ou plus : ${shown.join(", ")}${more}. Pesez 3 à 5 porcs par bande.`,
    action: {
      label: "Peser",
      route: "FarmLivestock",
      params: { farmId, initialTab: "weight" }
    }
  };
}

export async function evaluateSampleWeighingRules(
  prisma: PrismaClient,
  farmId: string,
  now: Date = new Date()
): Promise<ComputedSmartAlert[]> {
  const settings = await prisma.farmAlertSettings.findUnique({
    where: { farmId },
    select: { sampleWeighingReminderDays: true }
  });
  const days =
    settings?.sampleWeighingReminderDays ?? DEFAULT_SAMPLE_WEIGHING_REMINDER_DAYS;
  if (!(days > 0)) {
    return [];
  }

  const rows = await prisma.animal.findMany({
    where: {
      farmId,
      status: "active",
      productionCategory: { in: ["starter", "fattening"] }
    },
    select: {
      id: true,
      productionCategory: true,
      birthDate: true,
      entryDate: true,
      createdAt: true,
      weights: {
        orderBy: { measuredAt: "desc" },
        take: 1,
        select: { measuredAt: true }
      },
      livestockBatch: {
        select: {
          id: true,
          name: true,
          weights: {
            orderBy: { measuredAt: "desc" },
            take: 1,
            select: { measuredAt: true }
          }
        }
      }
    }
  });

  const animals: SampleWeighingAnimal[] = rows.map((r) => ({
    id: r.id,
    productionCategory: r.productionCategory,
    birthDate: r.birthDate,
    entryDate: r.entryDate,
    createdAt: r.createdAt,
    lastWeighedAt: r.weights[0]?.measuredAt ?? null,
    batch: r.livestockBatch
      ? {
          id: r.livestockBatch.id,
          name: r.livestockBatch.name,
          lastWeighedAt: r.livestockBatch.weights[0]?.measuredAt ?? null
        }
      : null
  }));

  const alert = buildSampleWeighingAlert(
    farmId,
    findSampleWeighingDueGroups(animals, now, days),
    days
  );
  return alert ? [alert] : [];
}
