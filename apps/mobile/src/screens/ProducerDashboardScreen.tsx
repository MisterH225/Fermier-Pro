import { currencyDisplayLabel } from "@fermier/types";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { MobileAppShell } from "../components/layout";
import { FarmDashboardAISection } from "../components/ai/FarmModuleAISection";
import { NotificationsHeaderButton } from "../components/notifications/NotificationsHeaderButton";
import { ShopOrdersTrackingCard } from "../components/notifications/ShopOrdersTrackingCard";
import { MeteoHeaderButton } from "../components/meteo/MeteoHeaderButton";

import { FeedStockLevelGauge, dashboardFeedItemEligibleForGauge, dashboardFeedItemToGauge } from "../components/feed";
import { FinanceOverviewKpiGrid } from "../components/finance/FinanceOverviewKpiGrid";
import { RentabilityHeroCard } from "../components/profitability/RentabilityHeroCard";
import { CategoryBreakdownPanel } from "../components/cheptel/overview/CategoryBreakdownPanel";
import { ScreenSection } from "../components/layout/ScreenSection";
import { EmptyStateCard } from "../components/common/EmptyStateCard";
import { Badge, Card, EmptyState, Note, Skeleton } from "../components/kit";
import { OnboardingBanner } from "../components/onboarding/OnboardingBanner";
import { PendingInvitationsBanner } from "../components/collaboration/PendingInvitationsBanner";
import { VetAppointmentActionsBanner } from "../components/vet/VetAppointmentActionsBanner";
import { ProducerActiveProposalsSection } from "../components/producer/ProducerActiveProposalsSection";
import { ProducerPendingMarketplaceBanner } from "../components/producer/ProducerPendingMarketplaceBanner";
import { ProducerProfileModal } from "../components/producer/ProducerProfileModal";
import { ProducerWelcomeHeader } from "../components/producer/ProducerWelcomeHeader";
import { WalletDashboardCard } from "../components/wallet/WalletDashboardCard";
import { SupportHeaderButton } from "../components/support/SupportHeaderButton";
import { ProjectIndicator, ProjectSwitcherModal } from "../components/projects";
import { useOnboardingResume } from "../context/OnboardingResumeContext";
import { useActiveProject, useActiveFarm } from "../context/ActiveProjectContext";
import { getProducerOnboardingState } from "../lib/onboardingState";
import { useBottomInset } from "../hooks/useBottomInset";
import { resolveActiveProfileAvatarUrl } from "../lib/profileAvatar";
import { useSession } from "../context/SessionContext";
import {
  fetchDashboardFeedStock,
  fetchFinanceOverview,
  fetchFarmCheptelOverview,
  fetchFarmProfitabilityDashboard,
  fetchDashboardGestations,
  fetchDashboardHealth,
  fetchFarms,
  postFarmSmartAlertsRefresh,
  type DashboardFeedStockItemDto,
  type DashboardGestationItemDto,
  type FinanceOverviewDto,
  type DashboardHealthDto
} from "../lib/api";
import { welcomeFirstName } from "../lib/userDisplay";
import {
  controlHeight,
  iconSize,
  radius,
  semantic,
  spacing,
  typography
} from "../theme/tokens";
import type { RootStackParamList } from "../types/navigation";
import { getQueryErrorMessage, getUserFacingError } from "../lib/userFacingError";

function formatMoney(n: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0
    }).format(n);
  } catch {
    return String(Math.round(n));
  }
}

function formatDay(iso: string | null | undefined, locale: string): string {
  if (!iso) {
    return "—";
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  return d.toLocaleDateString(locale, {
    day: "numeric",
    month: "short"
  });
}

/**
 * Tableau de bord producteur : cartes pilotées par l’API (aucune donnée locale fictive).
 * Finance : grille KPI via FinanceOverviewKpiGrid (plus de SmartChart ici).
 */
export function ProducerDashboardScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "en" ? "en" : "fr";
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const qc = useQueryClient();

  const {
    accessToken,
    activeProfileId,
    authMe,
    clientFeatures
  } = useSession();
  const { activeFarm, activeFarmId, farms, refreshFarms } = useActiveProject();
  const bottomInset = useBottomInset();
  const { requestResume } = useOnboardingResume();
  const onboardingState = getProducerOnboardingState(authMe, activeProfileId);
  const showOnboardingBanner = onboardingState === "skipped";
  const [profileOpen, setProfileOpen] = useState(false);
  const [projectSwitcherOpen, setProjectSwitcherOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [profitabilityPeriod, setProfitabilityPeriod] = useState<
    "current_month" | "current_quarter" | "current_year"
  >("current_month");
  const user = authMe?.user;
  const firstName = useMemo(() => welcomeFirstName(user), [user]);

  const activeProfile = useMemo(() => {
    if (!authMe || !activeProfileId) {
      return null;
    }
    return authMe.profiles.find((p) => p.id === activeProfileId) ?? null;
  }, [authMe, activeProfileId]);

  const isProducer = activeProfile?.type === "producer";
  const showMultiProjectIndicator = farms.filter(f => f.status === "active").length > 1;

  const farmId = activeFarmId;
  const farmName = activeFarm?.name ?? "";

  const financeEnabled = Boolean(
    farmId && accessToken && clientFeatures.finance
  );
  const feedEnabled = Boolean(
    farmId && accessToken && clientFeatures.feedStock
  );

  const financeQuery = useQuery({
    queryKey: ["financeOverview", farmId, activeProfileId],
    queryFn: () =>
      fetchFinanceOverview(accessToken!, farmId!, activeProfileId),
    enabled: financeEnabled,
    refetchInterval: 60_000
  });

  const profitabilityQuery = useQuery({
    queryKey: [
      "profitabilityDashboard",
      farmId,
      profitabilityPeriod,
      activeProfileId
    ],
    queryFn: () =>
      fetchFarmProfitabilityDashboard(
        accessToken!,
        farmId!,
        activeProfileId,
        profitabilityPeriod
      ),
    enabled: financeEnabled,
    refetchInterval: 120_000
  });

  const gestationsQuery = useQuery({
    queryKey: ["dashboardGestations", farmId, activeProfileId],
    queryFn: () =>
      fetchDashboardGestations(accessToken!, farmId!, activeProfileId),
    enabled: Boolean(farmId && accessToken),
    refetchInterval: 60_000
  });

  const healthQuery = useQuery({
    queryKey: ["dashboardHealth", farmId, activeProfileId],
    queryFn: () =>
      fetchDashboardHealth(accessToken!, farmId!, activeProfileId),
    enabled: Boolean(farmId && accessToken),
    refetchInterval: 60_000
  });

  const feedQuery = useQuery({
    queryKey: ["dashboardFeedStock", farmId, activeProfileId],
    queryFn: () =>
      fetchDashboardFeedStock(accessToken!, farmId!, activeProfileId),
    enabled: feedEnabled,
    refetchInterval: 60_000
  });

  const cheptelOverviewQ = useQuery({
    queryKey: ["cheptelOverview", farmId, activeProfileId],
    queryFn: () =>
      fetchFarmCheptelOverview(accessToken!, farmId!, activeProfileId),
    enabled: Boolean(farmId && accessToken),
    refetchInterval: 120_000
  });

  useEffect(() => {
    if (!farmId || !accessToken) {
      return;
    }
    void postFarmSmartAlertsRefresh(accessToken, farmId, activeProfileId)
      .then(() => {
        void qc.invalidateQueries({ queryKey: ["smartAlerts", farmId] });
        void qc.invalidateQueries({
          queryKey: ["smartAlerts", farmId, activeProfileId, "count"]
        });
      })
      .catch(() => undefined);
  }, [farmId, accessToken, activeProfileId, qc]);

  const onRefresh = useCallback(async () => {
    if (!farmId) {
      return;
    }
    setRefreshing(true);
    const tasks: Promise<unknown>[] = [];
    if (financeEnabled) {
      tasks.push(financeQuery.refetch(), profitabilityQuery.refetch());
    }
    tasks.push(gestationsQuery.refetch(), healthQuery.refetch());
    tasks.push(cheptelOverviewQ.refetch());
    if (feedEnabled) {
      tasks.push(feedQuery.refetch());
    }
    await Promise.all(tasks.map((p) => p.catch(() => undefined)));
    await refreshFarms().catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ["farms", activeProfileId] });
    if (farmId && accessToken) {
      await postFarmSmartAlertsRefresh(
        accessToken,
        farmId,
        activeProfileId
      ).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ["smartAlerts", farmId] });
      void qc.invalidateQueries({
        queryKey: ["smartAlerts", farmId, activeProfileId, "count"]
      });
    }
    setRefreshing(false);
  }, [
    farmId,
    accessToken,
    activeProfileId,
    financeEnabled,
    feedEnabled,
    financeQuery,
    profitabilityQuery,
    gestationsQuery,
    healthQuery,
    feedQuery,
    refreshFarms,
    qc
  ]);

  const dashboardHeader = (
    <View style={styles.heroBar}>
      <View style={styles.heroHeaderRow}>
        <View style={styles.heroWelcomeCluster}>
          <ProducerWelcomeHeader
            welcomeLabel={t("producer.welcomeLine")}
            firstName={firstName}
            avatarUrl={resolveActiveProfileAvatarUrl(authMe, activeProfileId)}
            onPressAvatar={() => setProfileOpen(true)}
          />
        </View>
        <View style={styles.heroActions}>
          <MeteoHeaderButton
            profileType="producer"
            iconColor={semantic.accent}
            style={styles.heroIconBtn}
          />
          <NotificationsHeaderButton
            iconColor={semantic.accent}
            farmId={farmId}
            farmName={farmName}
            style={styles.heroIconBtn}
          />
          <SupportHeaderButton
            iconColor={semantic.accent}
            style={styles.heroIconBtn}
          />
          <Pressable
            onPress={() => {
              if (!farmId || !farmName) {
                navigation.navigate("FarmList");
                return;
              }
              navigation.navigate("ProducerFarmSettings", { farmId, farmName });
            }}
            style={({ pressed }) => [
              styles.heroIconBtn,
              pressed && styles.pressed
            ]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t("producer.settingsButton")}
          >
            <Ionicons
              name="settings-outline"
              size={iconSize.md}
              color={semantic.accent}
            />
          </Pressable>
        </View>
      </View>
      {showMultiProjectIndicator ? (
        <ProjectIndicator onPress={() => setProjectSwitcherOpen(true)} />
      ) : null}
      {accessToken ? <WalletDashboardCard variant="producer" /> : null}
    </View>
  );

  return (
    <>
      <MobileAppShell customHeader={dashboardHeader} omitBottomTabBar>
        <ScrollView
          testID="producer-dashboard-screen"
          contentContainerStyle={[
            styles.wrap,
            { paddingBottom: bottomInset }
          ]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <PendingInvitationsBanner />
          <ShopOrdersTrackingCard />
          {clientFeatures.marketplace ? (
            <ProducerPendingMarketplaceBanner farmId={farmId} />
          ) : null}
          {accessToken && farmId ? (
            <VetAppointmentActionsBanner
              accessToken={accessToken}
              activeProfileId={activeProfileId}
              farmId={farmId}
            />
          ) : null}
          {showOnboardingBanner ? (
            <OnboardingBanner onComplete={requestResume} />
          ) : null}
          {clientFeatures.marketplace && farmId ? (
            <ProducerActiveProposalsSection farmId={farmId} />
          ) : null}
          {!farmId ? (
            showOnboardingBanner ? (
              <EmptyStateCard onConfigure={requestResume} />
            ) : (
              <EmptyState
                icon="business-outline"
                title={t("producer.dashboard.noFarmTitle")}
                message={t("producer.dashboard.noFarmBody")}
                actionLabel={t("producer.dashboard.openFarmList")}
                onAction={() => navigation.navigate("FarmList")}
              />
            )
          ) : (
            <>
            {financeEnabled ? (
              <View style={styles.heroRentability}>
                <RentabilityHeroCard
                  data={profitabilityQuery.data}
                  isLoading={profitabilityQuery.isPending}
                  currencySymbol={currencyDisplayLabel(
                    (financeQuery.data as FinanceOverviewDto | undefined)
                      ?.settings.currencySymbol
                  )}
                  period={profitabilityPeriod}
                  onPeriodChange={setProfitabilityPeriod}
                  onPressDetail={() =>
                    navigation.navigate("FarmFinance", {
                      farmId,
                      farmName,
                      initialTab: "rentabilite"
                    })
                  }
                />
              </View>
            ) : null}
            <DashboardSection
              title={t("producer.dashboard.financeTitle")}
              openLabel={t("producer.dashboard.open")}
              disabled={!financeEnabled}
              onPress={() =>
                navigation.navigate("FarmFinance", { farmId, farmName })
              }
            >
              <FinanceOverviewKpiGrid
                variant="bare"
                enabled={financeEnabled}
                overview={financeQuery.data as FinanceOverviewDto | undefined}
                isPending={financeQuery.isPending}
                error={
                  financeQuery.error instanceof Error
                    ? getUserFacingError(financeQuery.error, t)
                    : null
                }
                sectionTitle={t("producer.dashboard.financeTitle")}
                disabledHint={t("producer.dashboard.financeDisabled")}
                onPress={() =>
                  navigation.navigate("FarmFinance", { farmId, farmName })
                }
              />
            </DashboardSection>

            <GestationsCard
              items={gestationsQuery.data?.items}
              isPending={gestationsQuery.isPending}
              error={
                gestationsQuery.error instanceof Error
                  ? getUserFacingError(gestationsQuery.error, t)
                  : null
              }
              locale={locale}
              title={t("producer.dashboard.gestationsTitle")}
              openLabel={t("producer.dashboard.open")}
              dayAbbr={t("producer.dashboard.dayAbbr")}
              urgentLabel={t("producer.dashboard.urgentBadge")}
              onPress={() =>
                navigation.navigate("FarmLivestock", { farmId, farmName })
              }
              onRetry={() => void gestationsQuery.refetch()}
            />

            <HealthCard
              data={healthQuery.data}
              isPending={healthQuery.isPending}
              error={
                healthQuery.error instanceof Error
                  ? getUserFacingError(healthQuery.error, t)
                  : null
              }
              locale={locale}
              title={t("producer.dashboard.healthTitle")}
              openLabel={t("producer.dashboard.open")}
              labels={{
                vaccines: t("producer.dashboard.healthVaccines"),
                vet: t("producer.dashboard.healthVet"),
                diseases: t("producer.dashboard.healthDiseases"),
                mortality: t("producer.dashboard.healthMortality")
              }}
              dayAbbr={t("producer.dashboard.dayAbbr")}
              onPress={() =>
                navigation.navigate("FarmHealth", {
                  farmId,
                  farmName,
                  initialTab:
                    (healthQuery.data?.activeDiseaseCases?.count ?? 0) > 0
                      ? "disease"
                      : undefined
                })
              }
              onRetry={() => void healthQuery.refetch()}
            />

            <FeedStockCard
              enabled={feedEnabled}
              items={feedQuery.data?.items}
              isPending={feedQuery.isPending}
              error={
                feedQuery.error instanceof Error
                  ? getUserFacingError(feedQuery.error, t)
                  : null
              }
              locale={locale}
              title={t("producer.dashboard.feedTitle")}
              openLabel={t("producer.dashboard.open")}
              disabledHint={t("producer.dashboard.feedDisabled")}
              onPress={() =>
                navigation.navigate("FarmFeedStock", { farmId, farmName })
              }
              onRetry={() => void feedQuery.refetch()}
            />
            {(cheptelOverviewQ.data?.categoryBreakdown?.length ?? 0) > 0 ? (
              <ScreenSection title={t("cheptel.categoryBreakdown")}>
                <CategoryBreakdownPanel
                  rows={cheptelOverviewQ.data?.categoryBreakdown ?? []}
                />
              </ScreenSection>
            ) : null}
            {accessToken ? (
              <FarmDashboardAISection
                farmId={farmId}
                accessToken={accessToken}
                activeProfileId={activeProfileId}
                predictionTitle={t("predictions.sectionDashboard")}
              />
            ) : null}
          </>
          )}
        </ScrollView>
      </MobileAppShell>
      <ProducerProfileModal
        visible={profileOpen}
        onClose={() => setProfileOpen(false)}
      />
      <ProjectSwitcherModal
        visible={projectSwitcherOpen}
        onClose={() => setProjectSwitcherOpen(false)}
      />
    </>
  );
}

/** Bloc de l'accueil : titre de section + « Ouvrir », contenu dans une carte du kit. */
function DashboardSection({
  title,
  openLabel,
  children,
  onPress,
  disabled
}: {
  title: string;
  openLabel: string;
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.section, disabled && styles.sectionDisabled]}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {title}
        </Text>
        {disabled ? null : (
          <Pressable
            onPress={onPress}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel={`${openLabel} ${title}`}
            style={({ pressed }) => [styles.openLink, pressed && styles.pressed]}
          >
            <Text style={styles.openLinkText}>{openLabel}</Text>
            <Ionicons name="chevron-forward" size={iconSize.sm} color={semantic.accent} />
          </Pressable>
        )}
      </View>
      <Card padding="md" onPress={disabled ? undefined : onPress} accessibilityLabel={title}>
        {children}
      </Card>
    </View>
  );
}

function SectionSkeleton() {
  return (
    <View style={styles.skeleton}>
      <Skeleton width="70%" />
      <Skeleton width="50%" height={10} />
      <Skeleton width="60%" />
    </View>
  );
}

function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Note tone="danger" actionLabel={t("common.retry")} onAction={onRetry}>
      {message}
    </Note>
  );
}

function GestationsCard({
  items,
  isPending,
  error,
  locale,
  title,
  openLabel,
  dayAbbr,
  urgentLabel,
  onPress,
  onRetry
}: {
  items: DashboardGestationItemDto[] | undefined;
  isPending: boolean;
  error: string | null;
  locale: string;
  title: string;
  openLabel: string;
  dayAbbr: string;
  urgentLabel: string;
  onPress: () => void;
  onRetry: () => void;
}) {
  const list = items ?? [];
  return (
    <DashboardSection title={title} openLabel={openLabel} onPress={onPress}>
      {isPending && !items ? (
        <SectionSkeleton />
      ) : error ? (
        <SectionError message={error} onRetry={onRetry} />
      ) : list.length === 0 ? (
        <Text style={styles.muted}>—</Text>
      ) : (
        <View>
          {list.slice(0, 4).map((it, i, arr) => (
            <View
              key={it.animalId}
              style={[styles.gestRow, i < arr.length - 1 && styles.rowDivider]}
            >
              <View style={styles.iconTile}>
                <Ionicons name="paw-outline" size={iconSize.md} color={semantic.accent} />
              </View>
              <View style={styles.gestMain}>
                <Text style={styles.gestName} numberOfLines={1}>
                  {it.label}
                </Text>
                <Text style={styles.gestMeta}>
                  {formatDay(it.expectedFarrowingAt, locale)} · {it.daysRemaining}{" "}
                  {dayAbbr}
                </Text>
              </View>
              {it.urgent ? <Badge label={urgentLabel} tone="danger" /> : null}
            </View>
          ))}
        </View>
      )}
    </DashboardSection>
  );
}

function HealthCard({
  data,
  isPending,
  error,
  locale,
  title,
  openLabel,
  labels,
  dayAbbr,
  onPress,
  onRetry
}: {
  data: DashboardHealthDto | undefined;
  isPending: boolean;
  error: string | null;
  locale: string;
  title: string;
  openLabel: string;
  labels: {
    vaccines: string;
    vet: string;
    diseases: string;
    mortality: string;
  };
  dayAbbr: string;
  onPress: () => void;
  onRetry: () => void;
}) {
  if (isPending && !data) {
    return (
      <DashboardSection title={title} openLabel={openLabel} onPress={onPress}>
        <SectionSkeleton />
      </DashboardSection>
    );
  }
  if (error) {
    return (
      <DashboardSection title={title} openLabel={openLabel} onPress={onPress}>
        <SectionError message={error} onRetry={onRetry} />
      </DashboardSection>
    );
  }
  const v0 = data?.upcomingVaccines?.[0];
  const vaccineLine = v0
    ? `${formatDay(v0.dueAt, locale)} · ${v0.title}${v0.animalHint ? ` (${v0.animalHint})` : ""}`
    : "—";
  const vet = data?.nextVetConsultation;
  const vetLine = vet
    ? `${formatDay(vet.openedAt, locale)} · ${vet.subject}`
    : "—";
  const dis = data?.activeDiseaseCases;
  const disLine =
    dis && dis.count > 0
      ? dis.byType.length > 0
        ? `${dis.count} · ${dis.byType.map((b) => `${b.title} (${b.count})`).join(", ")}`
        : `${dis.count}`
      : "0";
  const mort =
    data?.mortalityRate30d != null
      ? `${(Number(data.mortalityRate30d) * 100).toLocaleString(locale, { maximumFractionDigits: 2 })} % (${data.mortalityWindowDays} ${dayAbbr})`
      : "—";
  const cells: { key: string; label: string; value: string; alert?: boolean }[] = [
    { key: "diseases", label: labels.diseases, value: disLine, alert: (dis?.count ?? 0) > 0 },
    { key: "mortality", label: labels.mortality, value: mort },
    { key: "vaccines", label: labels.vaccines, value: vaccineLine },
    { key: "vet", label: labels.vet, value: vetLine }
  ];

  return (
    <DashboardSection title={title} openLabel={openLabel} onPress={onPress}>
      <View style={styles.statGrid}>
        {cells.map((c) => (
          <View key={c.key} style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={1}>
              {c.label}
            </Text>
            <Text
              style={[styles.statValue, c.alert && styles.statValueAlert]}
              numberOfLines={2}
            >
              {c.value}
            </Text>
          </View>
        ))}
      </View>
    </DashboardSection>
  );
}

function FeedStockCard({
  enabled,
  items,
  isPending,
  error,
  locale,
  title,
  openLabel,
  disabledHint,
  onPress,
  onRetry
}: {
  enabled: boolean;
  items: DashboardFeedStockItemDto[] | undefined;
  isPending: boolean;
  error: string | null;
  locale: string;
  title: string;
  openLabel: string;
  disabledHint: string;
  onPress: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const list = (items ?? []).filter(dashboardFeedItemEligibleForGauge);
  return (
    <DashboardSection
      title={title}
      openLabel={openLabel}
      onPress={onPress}
      disabled={!enabled}
    >
      {!enabled ? (
        <Text style={styles.muted}>{disabledHint}</Text>
      ) : isPending && !items ? (
        <SectionSkeleton />
      ) : error ? (
        <SectionError message={error} onRetry={onRetry} />
      ) : list.length === 0 ? (
        <Text style={styles.muted}>—</Text>
      ) : (
        <View style={styles.feedGaugeList}>
          {list.slice(0, 4).map((it, index) => {
            const gauge = dashboardFeedItemToGauge(it, index, t, locale);
            return (
              <FeedStockLevelGauge
                key={gauge.key}
                name={gauge.name}
                subtitle={gauge.subtitle}
                displayValue={gauge.displayValue}
                percent={gauge.percent}
                gaugeColor={gauge.gaugeColor}
                dotColor={gauge.dotColor}
                daysLabel={gauge.daysLabel}
                variant="embedded"
              />
            );
          })}
        </View>
      )}
    </DashboardSection>
  );
}

const styles = StyleSheet.create({
  heroBar: {
    flexDirection: "column",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: semantic.border,
    backgroundColor: semantic.surface
  },
  heroHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  heroWelcomeCluster: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  heroActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs
  },
  heroIconBtn: {
    width: controlHeight.sm,
    height: controlHeight.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill
  },
  pressed: {
    opacity: 0.85
  },
  wrap: {
    padding: spacing.lg,
    gap: spacing.md
  },
  heroRentability: {
    width: "100%"
  },
  section: {
    gap: spacing.sm
  },
  sectionDisabled: {
    opacity: 0.55
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm
  },
  sectionTitle: {
    ...typography.section,
    color: semantic.text,
    flex: 1
  },
  openLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs
  },
  openLinkText: {
    ...typography.label,
    color: semantic.accent
  },
  skeleton: {
    gap: spacing.sm
  },
  muted: {
    ...typography.body,
    color: semantic.textMuted
  },
  gestRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: semantic.border
  },
  iconTile: {
    width: controlHeight.sm,
    height: controlHeight.sm,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: semantic.accentSoft
  },
  gestMain: { flex: 1, minWidth: 0 },
  gestName: {
    ...typography.rowTitle,
    color: semantic.text
  },
  gestMeta: {
    ...typography.caption,
    color: semantic.textMuted
  },
  statGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: spacing.md
  },
  statCell: {
    width: "50%",
    paddingRight: spacing.sm,
    gap: spacing.xs
  },
  statLabel: {
    ...typography.caption,
    color: semantic.textMuted
  },
  statValue: {
    ...typography.rowTitle,
    color: semantic.text
  },
  statValueAlert: {
    color: semantic.status.danger.solid
  },
  feedGaugeList: { gap: spacing.xs }
});
