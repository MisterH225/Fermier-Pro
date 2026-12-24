/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Nouveau code : `semantic` + `roleAccents.producer` + `shapeRadius` / `elevation`.
 * Les anciennes teintes « olive » et pastels en dur sont ramenées sur la rampe
 * verte de marque, les statuts et les teintes catégorielles. Voir `theme/SCALE.md`.
 */
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import {
  elevation,
  fontSize,
  palette,
  radius,
  roleAccents,
  semantic,
  shapeRadius
} from "./tokens";

const { green, amber, red, orange, neutral, terracotta, violet, blue } = palette;
const accent = roleAccents.producer;
const dv = semantic.dataviz;
const st = semantic.status;

/** @deprecated Utiliser `semantic` / `roleAccents.producer` (theme/tokens). */
export const producerColors = {
  /** Vert producteur (accent — CTA / navigation). */
  primary: accent.accent,
  primarySoft: green[400],
  primaryLight: accent.accentSoft,
  primaryMuted: accent.accentMuted,
  primaryDark: green[800],
  /** Ex-olive marketplace → rampe verte de marque. */
  olive: green[700],
  oliveDark: green[900],
  oliveMuted: semantic.textMuted,
  oliveBorder: semantic.border,
  oliveBorderWarm: semantic.border,
  oliveWash: green[50],
  oliveWashSoft: green[50],
  oliveCanvas: semantic.background,
  oliveCard: semantic.surface,
  oliveInk: neutral[700],
  oliveInkMuted: semantic.textDisabled,
  oliveClosedText: st.warning.onSoft,
  /** Chips filtre consultations / search. */
  oliveChipBg: green[100],
  olivePlaceholder: semantic.textDisabled,
  oliveOnlineBg: st.success.subtle,
  oliveOnlineFg: st.success.onSoft,
  oliveOnlineDot: green[500],
  oliveNeutralBg: semantic.background,
  oliveComposerBorder: green[700],
  oliveBannerBorder: green[200],
  dangerSoftBg: st.danger.soft,
  errorSoftBg: st.danger.subtle,
  secondary: green[50],
  accent: terracotta[600],
  canvas: semantic.background,
  background: semantic.surface,
  cardBg: semantic.surface,
  onPrimary: accent.onAccent,
  textPrimary: semantic.text,
  textSecondary: semantic.textMuted,
  textMuted: semantic.textSubtle,
  textTertiary: semantic.textMuted,
  success: st.success.solid,
  successDeep: green[700],
  warning: st.warning.solid,
  warningDeep: amber[700],
  danger: st.danger.solid,
  dangerDeep: red[700],
  dangerAlt: red[700],
  border: semantic.border,
  modalScrim: semantic.overlay,
  /** Pastels KPI / finance. */
  kpiBlue: st.info.soft,
  kpiGreen: st.success.soft,
  kpiAmber: st.warning.subtle,
  kpiAmberSoft: st.warning.soft,
  kpiRose: st.danger.subtle,
  kpiOlive: green[50],
  financeIndigoBg: dv.indigo.soft,
  financeIndigoText: dv.indigo.solid,
  chartOrange: dv.orange.solid,
  chartBlue: dv.blue.solid,
  chartYellow: dv.yellow.solid,
  chartGreen: dv.green.solid,
  /** Modules FarmDetail. */
  moduleTealBorder: dv.teal.solid,
  moduleTealBg: dv.teal.soft,
  moduleIndigoBorder: dv.indigo.solid,
  moduleIndigoBg: dv.indigo.soft,
  moduleIndigoText: semantic.text,
  moduleBrownBorder: amber[700],
  moduleBrownText: semantic.text,
  moduleSlateBorder: dv.slate.solid,
  moduleSlateBg: dv.slate.soft,
  moduleSlateText: semantic.text,
  moduleLimeBorder: green[400],
  moduleLimeText: green[800],
  memberChipBg: green[50],
  memberChipBorder: green[200],
  memberCardBorder: semantic.border,
  successMintBg: st.success.subtle,
  dangerStrong: red[700],
  coralBorder: terracotta[300],
  /** Marque Telegram (écran Support). */
  telegram: semantic.brand.telegram,
  telegramSoft: `${semantic.brand.telegram}18`,
  visitHighlightBg: st.info.subtle,
  visitHighlightBorder: blue[200],
  healthPink: dv.pink.solid,
  healthPurpleBg: violet[100],
  healthPurple: violet[800],
  scoreGood: green[400],
  scoreMid: amber[400],
  scoreLow: orange[400],
  scoreIconBg: st.warning.subtle,
  chartDisease: dv.red.solid,
  chartAccident: dv.yellow.solid,
  chartUnknown: dv.slate.solid,
  chartOther: dv.blue.solid,
  chartOk: dv.teal.solid,
  settingsGreen: accent.accent,
  cguSoftBg: green[100],
  warnOrange: orange[700]
} as const;

/** @deprecated Rayons partagés : utiliser `shapeRadius` / `radius` (theme/tokens). */
export const producerRadius = {
  card: shapeRadius.card,
  button: shapeRadius.button,
  search: shapeRadius.input,
  pill: radius.pill,
  day: radius.md,
  iconBtn: shapeRadius.iconButton
} as const;

/** @deprecated Élévation partagée : utiliser `elevation` (theme/tokens). */
export const producerShadow = {
  card: elevation.none,
  floating: elevation.lg,
  soft: elevation.none
} as const;

/** En-tête stack + fond des écrans producteur. */
export const producerStackScreenOptions: NativeStackNavigationOptions = {
  headerStyle: { backgroundColor: producerColors.cardBg },
  headerTintColor: producerColors.primary,
  headerTitleStyle: {
    fontWeight: "700",
    fontSize: fontSize.lg,
    color: producerColors.textPrimary
  },
  headerShadowVisible: false,
  headerBackTitle: "",
  contentStyle: {
    backgroundColor: producerColors.canvas
  }
};
