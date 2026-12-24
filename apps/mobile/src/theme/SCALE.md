# Design tokens mobile (`theme/tokens`)

Source unique des couleurs, rayons, ombres, typo et espacements de l'app.
Tout nouveau code importe depuis `theme/tokens` :

```ts
import { semantic, roleAccents, semanticForRole, spacing, radius, fontSize } from "../theme/tokens";
```

Les modules historiques (`mobileTheme`, `producerTheme`, `vetTheme`, `buyerTheme`,
`merchantTheme`, `technicianTheme`, `marketplaceTheme`, `authTheme`, `profileTheme`,
`tabColors`, `chartPalette`, `compositionUiTone`, `components/common/rolePalette`)
sont des **adaptateurs `@deprecated`** : mêmes noms d'export, valeurs lues dans les
tokens. Ne pas y ajouter de couleur ; migrer les écrans vers `semantic` au fil de l'eau.

## Les trois couches de couleur

```
palette  ──▶  semantic  ──▶  roles
(primitives)  (usages)       (accent par profil)
```

| Couche | Fichier | Contenu | Qui le lit |
|--------|---------|---------|------------|
| 1. `palette` | `tokens/palette.ts` | Rampes 50→900 : `neutral` (zinc), `green` (marque), `blue`, `violet`, `terracotta`, `orange`, `red`, `amber` ; teintes `categorical` (graphiques, alignées sur `apps/api/src/feed-stock/feed-type-colors.ts`) ; exceptions `brand` (lime du logo, Telegram) et `illustration` (cochon par défaut). | **Uniquement** `semantic.ts`, `roles.ts` et les adaptateurs. C'est le seul fichier de l'app autorisé à contenir des hex. |
| 2. `semantic` | `tokens/semantic.ts` | Couleurs par usage : `background`, `surface`, `surfaceMuted`, `border`, `borderStrong`, `text`, `textStrong`, `textMuted`, `textSubtle`, `textDisabled`, `textInverse`, `overlay`, `focus`, `accent*`, `status.{success,warning,danger,info}.{solid,soft,subtle,border,onSolid,onSoft,text,vivid}`, `inverse.*` (bandeaux sombres), `dataviz.*` (séries et catégories), `brand.*`, `illustration.*`. | Écrans et composants. |
| 3. `roles` | `tokens/roles.ts` | `roleAccents[role]` (producteur vert, vétérinaire bleu, acheteur violet, commerçant terracotta, technicien orange) et `semanticForRole(role)`. | Écrans dépendant du profil. |

### Règle des rôles

Un rôle ne surcharge **que** son accent : `accent`, `accentSoft`, `onAccent`
(plus les variantes dérivées `accentStrong` / `accentMuted` et la série `chart`,
calculées depuis la même rampe). Fond, surfaces, texte, bordures, statuts,
rayons, ombres, typo et espacements sont **partagés** par tous les rôles.
`semantic.accent` = accent producteur (rôle par défaut).

### Statuts

| Token | Rampe | Usage |
|-------|-------|-------|
| `solid` | 600 (700 pour warning) | bouton / pastille pleine, texte `onSolid` dessus |
| `soft` | 100 | fond de badge / bannière, texte `onSoft` dessus |
| `subtle` | 50 | fond très léger |
| `border` | 300 | bordure d'un bloc `soft` / `subtle` |
| `onSoft` | 800 | texte sur `soft` / `subtle` |
| `text` | 700 | texte du statut sur `surface`, `background` ou `subtle` (erreur de champ, montant négatif) |
| `vivid` | 500 | icône, point, jauge, trait — **pas pour du texte** |

### Contraste

`__tests__/tokensContrast.test.ts` vérifie WCAG AA (4,5:1) pour : `text`,
`textStrong`, `textMuted`, `textSubtle` sur les trois fonds ; `onSolid`/`solid`,
`onSoft`/`soft`/`subtle`, `solid` et `text` sur surface pour chaque statut ;
textes `inverse.*` sur `inverse.surface` ; accent de chaque rôle sur blanc,
`background` et `accentSoft`. `textDisabled` et `vivid` ne sont pas soumis à AA.

## Échelles partagées (`tokens/scale.ts`)

### `spacing` (padding / margin / gap)

| Token | `xs` | `sm` | `md` | `lg` | `xl` | `xxl` |
|-------|------|------|------|------|------|-------|
| Valeur | 4 | 8 | 12 | 16 | 20 | 24 |

`0` est toujours autorisé.

### `radius` (5 valeurs) et `shapeRadius`

| Token | Valeur | Remplace (arrondi au plus proche) |
|-------|--------|-----------------------------------|
| `sm`  | 8      | 1–9, ancien `sm` 10               |
| `md`  | 12     | 10–14, ancien `md` 14             |
| `lg`  | 16     | 15–18                             |
| `xl`  | 22     | 19–36 (cartes rôle buyer/merchant)|
| `pill`| 999    | 99, 999, cercles pleins           |

Égalité de distance : on privilégie la valeur **supérieure** (ex. 10 → `md` 12,
14 → `lg` 16). Un cercle (`width / 2`) s'écrit `radius.pill`.

`shapeRadius` fixe le rayon par composant, identique pour tous les rôles :
`card` / `button` / `input` / `iconButton` = `lg`, `tile` = `md`, `chip` = `pill`,
`sheet` = `xl`.

### `fontSize` (6 valeurs), `fontWeight`, `typography`

| Token | Valeur | Remplace (arrondi au plus proche) |
|-------|--------|-----------------------------------|
| `xs`  | 11     | ≤11, ancien meta 12 → `sm`        |
| `sm`  | 13     | 12–13                             |
| `md`  | 15     | 14–15                             |
| `lg`  | 17     | 16–18                             |
| `xl`  | 22     | 19–24                             |
| `xxl` | 28     | ≥25                               |

### Styles de texte (`typography`)

Nouveau code : un des 7 rôles, jamais un couple `fontSize` + `fontWeight` écrit à la main.

| Rôle | Taille | Graisse | Usage |
|------|--------|---------|-------|
| `amount` | 28 | bold | Montant mis en avant (solde, total) |
| `screenTitle` | 22 | bold | Titre d'écran racine |
| `section` | 17 | bold | Titre de section, titre d'en-tête de détail |
| `rowTitle` | 15 | semibold | Titre de ligne de liste ou de carte |
| `body` | 15 | regular | Texte courant |
| `label` | 13 | semibold | Libellé de champ, sous-titre de ligne |
| `caption` | 11 | semibold | Badge, onglet |

Trois graisses seulement : `regular` (400), `semibold` (600), `bold` (700)
(`allowedFontWeights`). Les anciennes clés `title`, `cardTitle`, `sectionTitle`
et `meta` restent pour les écrans existants et sont `@deprecated`.

Montants : `formatFarmMoney` (montant complet, « 28 000 FCFA ») ou
`formatMoneyCompact` (chiffres clés, « 1,25 M FCFA ») dans `lib/formatMoney.ts`.
Pas de formateur local dans un écran.

### Icônes (`iconSize`) et hauteurs (`controlHeight`)

Ionicons, variante `-outline` uniquement ; pas d'emoji dans l'interface
(un emoji saisi par l'utilisateur reste affiché tel quel).

| Token | `sm` | `md` | `lg` | `xl` |
|-------|------|------|------|------|
| `iconSize` | 16 (dans le texte) | 20 (boutons, listes) | 24 (en-têtes, onglets) | 28 (états vides) |

`controlHeight` : `sm` 44 (bouton texte, bouton icône), `md` 52 (bouton,
champ, liste déroulante), `row` 64 (ligne de liste, hauteur minimale).

### `elevation`

Une seule échelle d'ombre (`none`, `sm`, `md`, `lg`), couleur d'ombre neutre,
partagée par tous les rôles.

## Ajouter une couleur

1. Chercher d'abord un token existant (`semantic.*`, `roleAccents.*`) : un écran
   n'introduit jamais de hex.
2. Si l'usage est nouveau, ajouter un token **sémantique** dans `semantic.ts`
   qui pointe vers une teinte existante de `palette.ts` (nommer l'usage, pas la
   couleur : `status.warning.text`, pas `brownish`).
3. Seulement si aucune teinte de rampe ne convient : ajouter la teinte dans
   `palette.ts` (dans une rampe, ou dans `categorical` / `brand` / `illustration`
   avec un commentaire), puis l'exposer via `semantic.ts`.
4. Si c'est une paire texte/fond, l'ajouter à `tokensContrast.test.ts`.
5. Un accent de rôle ne se change que dans `roles.ts` (rampe + pas 600/700).

## Garde-fou (`__tests__/designTokensGuard.test.ts`)

Sur `screens/` et `components/` (hors `theme/`, tests, scripts, assets) :

- aucun hex en dur ;
- `borderRadius` et `fontSize` numériques uniquement dans les échelles ci-dessus ;
- padding / margin / gap numériques hors échelle : la dette existante est figée
  par fichier dans `__tests__/spacingBaseline.json`. Un fichier qui dépasse son
  compte échoue ; un fichier qui le réduit impose de régénérer la baseline
  (cliquet) :

```sh
cd apps/mobile
UPDATE_SPACING_BASELINE=1 npx jest src/theme/__tests__/designTokensGuard.test.ts
```

Ne jamais régénérer la baseline pour faire passer une **hausse** : utiliser
`spacing.*`.

## Kit de composants (`components/kit`)

Une pièce par besoin, partagée par les cinq profils ; seul l'accent du profil
actif change (`useKitAccent`). Les écrans migrent vers le kit écran par écran.
Les anciens `PrimaryButton`, `SecondaryButton`, `ui/Card`, `SurfaceCard`,
`StatusBadge` et `EmptyStateCard` sont désormais des enveloppes du kit
(`@deprecated`) : même API, rendu du kit.

| Besoin | Composant | Règle |
|--------|-----------|-------|
| Action | `Button` | 4 variantes (`primary`, `secondary`, `danger`, `text`), 52 px, pilule. Un seul `primary` par écran. |
| Action en en-tête | `IconButton` | Rond 44 px, `label` obligatoire. |
| Bloc | `Card` | Blanc, rayon 16, bordure fine, sans ombre. |
| Saisie | `TextField` | Libellé au-dessus, 52 px, `suffix` pour l'unité, erreur sous le champ. |
| Choix > 5 options | `SelectField` | Ouvre une feuille en bas d'écran. |
| Choix 2 à 5 options | `ChipGroup` / `Chip` | Sélection = accent plein. |
| Statut | `Badge` | Fond pastel, jamais plein. |
| Message dans l'écran | `Note` | Info, réussite, avertissement, erreur avec « Réessayer ». |
| Liste | `ListRow` | 64 px, tuile d'icône 40, une valeur à droite. |
| Chiffre clé | `KpiTile` | Libellé, valeur, tendance. |
| Rien à afficher | `EmptyState` | Dit quoi faire et propose le bouton. |
| Chargement | `Skeleton`, `SkeletonList` | La roue reste dans les boutons. |
| Écran qui charge | `ScreenLoading` | Squelette de liste à la place de la roue centrée. |
| Écran en erreur | `ScreenError` | Message d'erreur du kit, « Réessayer » si la donnée peut être rechargée. |
| En-tête | `ScreenHeader` | `root` (titre 22 à gauche) ou `detail` (retour, titre 17 centré). |
| Action principale | `ActionBar` | Fixe en bas, au-dessus de la zone de geste. |
| Confirmation courte | `ToastProvider` / `useToast` | 2,5 s ; pas pour les erreurs. |

`Alert.alert` ne sert plus qu'à confirmer une action destructrice.

### Barre d'onglets

Une seule barre pour les cinq profils : `components/navigation/RoleTabBar`.
Pilule blanche de 64 px, bordure fine, ombre `elevation.lg` ; icône 24 au-dessus
du libellé ; onglet actif = icône pleine et libellé dans l'accent du profil ;
bouton rond « Menu » plein dans l'accent. `MainTabBar`, `VetTabBar`,
`BuyerTabBar`, `TechTabBar` et `MerchantTabBar` ne donnent plus que la liste
des onglets et le profil.

### Accueil producteur

Chaque bloc : titre de section (17) et lien « Ouvrir » au-dessus, contenu dans
une `Card` du kit. Chargement en squelette, erreur en `Note` avec « Réessayer ».
`FinanceOverviewKpiGrid` accepte `variant="bare"` (grille seule) pour ce cas.

### Tuiles chiffre clé (`kpiTones`)

Six tons harmonisés pour `CheptelStyleKpiCard` (cheptel, gestation, santé,
finance, rentabilité) : `green`, `teal`, `sky`, `violet`, `rose`, `gold`.
Fond 50, bordure 100, valeur 700 (ambre 800), repère et mini-graphe 500.
Pas de bleu sombre ni d'orange clair.
