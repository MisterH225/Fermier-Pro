import { useEffect, useMemo, useState, useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MerchantProductPhotoGrid } from "./MerchantProductPhotoGrid";
import { PlatformFeePreview } from "../common/PlatformFeePreview";
import { useModal } from "../modals/useModal";
import { useSession } from "../../context/SessionContext";
import {
  createMerchantProduct,
  deleteMerchantProduct,
  fetchMerchantCategories,
  fetchMerchantMe,
  fetchMerchantProducts,
  isSubscriptionLimitError,
  publishMerchantProduct,
  resubmitMerchantProduct,
  updateMerchantProduct,
  type MerchantProductDto
} from "../../lib/api";
import { formatApiError } from "../../lib/apiErrors";
import {
  appendCategoryDetails,
  categoryExtraFields
} from "../../lib/merchantCategoryFields";
import { resolveMerchantShopId } from "../../lib/merchantShop";
import { validateMerchantProductFormInput } from "../../lib/merchantProductForm";
import {
  computeSellerFeeBreakdown,
  parsePriceInput
} from "../../lib/platformFees";
import { MERCHANT_PRODUCT_UNIT_PRESETS } from "../../lib/merchantProductUnits";
import { merchantColors } from "../../theme/merchantTheme";
import { mobileColors, mobileRadius, mobileSpacing, mobileFontSize } from "../../theme/mobileTheme";
import { useBottomInset } from "../../hooks/useBottomInset";
import { marketplaceColors } from "../../theme/marketplaceTheme";
import { controlHeight, radius, semantic, spacing, typography } from "../../theme/tokens";

/** useFocusEffect exige un NavigationContainer — hors onboarding uniquement. */
function RefetchOnNavigationFocus({ onFocus }: { onFocus: () => void }) {
  useFocusEffect(
    useCallback(() => {
      onFocus();
    }, [onFocus])
  );
  return null;
}

export type MerchantProductFormProps = {
  shopId?: string | null;
  productId?: string;
  mode?: "stack" | "onboarding";
  allowPublish?: boolean;
  onSuccess: (product: MerchantProductDto) => void | Promise<void>;
  /** Après soft-delete réussi (édition stack uniquement). */
  onDeleted?: () => void | Promise<void>;
  onSkip?: () => void;
  onNeedShop?: () => void;
  /** Publish bloqué faute d'abonnement (onboarding → revenir au choix de forfait). */
  onSubscriptionRequired?: () => void;
  /** Limite atteinte → écran Premium (stack). */
  onUpgradeToPremium?: () => void;
};

export function MerchantProductForm({
  shopId: propShopId,
  productId,
  mode = "stack",
  allowPublish = true,
  onSuccess,
  onDeleted,
  onSkip,
  onNeedShop,
  onSubscriptionRequired,
  onUpgradeToPremium
}: MerchantProductFormProps) {
  const { t } = useTranslation();
  const { open } = useModal();
  const { accessToken, activeProfileId, platformFees } = useSession();
  const queryClient = useQueryClient();
  const bottomInset = useBottomInset();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [unitLabel, setUnitLabel] = useState("");
  const [stock, setStock] = useState("1");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(propShopId ?? null);
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingProduct, setExistingProduct] = useState<MerchantProductDto | null>(
    null
  );

  const meQ = useQuery({
    queryKey: ["merchant-me", activeProfileId],
    queryFn: () => fetchMerchantMe(accessToken!, activeProfileId!),
    enabled: Boolean(accessToken && activeProfileId),
    staleTime: 0
  });

  const catsQ = useQuery({
    queryKey: ["merchant-categories"],
    queryFn: () => fetchMerchantCategories(accessToken!),
    enabled: Boolean(accessToken)
  });

  const productsQ = useQuery({
    queryKey: ["merchant-products", activeProfileId],
    queryFn: () => fetchMerchantProducts(accessToken!, activeProfileId!),
    enabled: Boolean(accessToken && activeProfileId && productId)
  });

  const selectedCategory = useMemo(
    () => (catsQ.data ?? []).find((c) => c.id === categoryId) ?? null,
    [catsQ.data, categoryId]
  );

  const extraFields = useMemo(
    () => categoryExtraFields(selectedCategory),
    [selectedCategory]
  );

  useEffect(() => {
    if (propShopId) {
      setSelectedShopId(propShopId);
    }
  }, [propShopId]);

  const refetchMe = meQ.refetch;
  const refetchCats = catsQ.refetch;
  const refetchCatalog = useCallback(() => {
    void refetchMe();
    void refetchCats();
  }, [refetchMe, refetchCats]);

  // Onboarding est hors NavigationContainer : useFocusEffect y plante.
  useEffect(() => {
    if (mode !== "onboarding") {
      return;
    }
    refetchCatalog();
  }, [mode, refetchCatalog]);

  const shopId = useMemo(
    () => resolveMerchantShopId(meQ.data, selectedShopId ?? propShopId),
    [meQ.data, selectedShopId, propShopId]
  );

  const shops = meQ.data?.shops ?? [];

  const sellerFeeBreakdown = useMemo(() => {
    const parsed = parsePriceInput(price);
    if (parsed == null) {
      return null;
    }
    return computeSellerFeeBreakdown(
      parsed,
      platformFees.marketplaceSellerCommissionRate
    );
  }, [price, platformFees.marketplaceSellerCommissionRate]);

  useEffect(() => {
    if (catsQ.data?.[0] && !categoryId) {
      setCategoryId(catsQ.data[0].id);
    }
  }, [catsQ.data, categoryId]);

  useEffect(() => {
    if (shopId && !selectedShopId) {
      setSelectedShopId(shopId);
    }
  }, [shopId, selectedShopId]);

  useEffect(() => {
    if (!productId || !productsQ.data) return;
    const existing = productsQ.data.find((p) => p.id === productId);
    if (!existing) return;
    setExistingProduct(existing);
    setName(existing.name);
    setPrice(String(existing.price));
    setUnitLabel(existing.unitLabel?.trim() ?? "");
    setStock(String(existing.stock));
    setDescription(existing.description ?? "");
    setCategoryId(existing.categoryId);
    setPhotoUrls(existing.photoUrls ?? []);
    if (existing.shopId) {
      setSelectedShopId(existing.shopId);
    }
  }, [productId, productsQ.data]);

  const isModeratedRemoved = existingProduct?.status === "moderated_removed";
  const isResubmissionReview = existingProduct?.status === "resubmission_review";
  const canResubmit =
    isModeratedRemoved && (existingProduct?.resubmissionCount ?? 0) < 2;
  const resubmitBlocked =
    isModeratedRemoved && (existingProduct?.resubmissionCount ?? 0) >= 2;
  const hidePublish =
    isModeratedRemoved || isResubmissionReview || !allowPublish;

  const submit = async (mode: "save" | "publish" | "resubmit" = "save") => {
    const resolvedShopId = resolveMerchantShopId(meQ.data, selectedShopId ?? propShopId);
    if (!accessToken || !activeProfileId || !resolvedShopId) {
      setError(t("merchant.product.needShop"));
      return;
    }
    const validation = validateMerchantProductFormInput({
      name,
      price,
      stock,
      categoryId
    });
    if (!validation.ok) {
      setError(t(validation.errorKey));
      return;
    }
    const p = validation.price;
    const s = validation.stock;
    const resolvedCategoryId = categoryId!;
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        categoryId: resolvedCategoryId,
        description: appendCategoryDetails(description, selectedCategory, extras),
        unitLabel: unitLabel.trim() || null,
        price: p,
        stock: s,
        photoUrls
      };
      let saved: MerchantProductDto;
      if (productId) {
        saved = await updateMerchantProduct(accessToken, activeProfileId, productId, body);
      } else {
        saved = await createMerchantProduct(accessToken, activeProfileId, resolvedShopId, body);
      }
      if (mode === "publish" && saved.status !== "published") {
        saved = await publishMerchantProduct(accessToken, activeProfileId, saved.id);
      }
      if (mode === "resubmit") {
        saved = await resubmitMerchantProduct(accessToken, activeProfileId, saved.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["merchant-products", activeProfileId] });
      await queryClient.invalidateQueries({ queryKey: ["merchant-me", activeProfileId] });
      await queryClient.invalidateQueries({ queryKey: ["merchant-dashboard", activeProfileId] });
      await onSuccess(saved);
    } catch (e) {
      if (isSubscriptionLimitError(e) && e.code === "PRODUCT_LIMIT_REACHED") {
        const limit =
          meQ.data?.maxActiveProducts ??
          meQ.data?.standardMaxProductsPerShop ??
          null;
        const goPremium =
          onUpgradeToPremium ?? onSubscriptionRequired ?? (() => undefined);
        open("upgrade-limit", {
          code: e.code,
          limit,
          onUpgrade: goPremium
        });
        return;
      }
      const msg = formatApiError(e);
      const needsSub =
        msg.includes("SUBSCRIPTION_REQUIRED") ||
        /abonnement|subscription/i.test(msg);
      if (needsSub && onSubscriptionRequired) {
        onSubscriptionRequired();
        return;
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (mode: "save" | "publish" | "resubmit") => {
    void submit(mode);
  };

  const handleDelete = () => {
    if (!accessToken || !activeProfileId || !productId || mode !== "stack") {
      return;
    }
    Alert.alert(
      t("merchant.products.deleteTitle"),
      t("merchant.products.deleteBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("merchant.products.deleteConfirm"),
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError(null);
              try {
                await deleteMerchantProduct(
                  accessToken,
                  activeProfileId,
                  productId
                );
                await queryClient.invalidateQueries({
                  queryKey: ["merchant-products", activeProfileId]
                });
                await queryClient.invalidateQueries({
                  queryKey: ["merchant-me", activeProfileId]
                });
                await queryClient.invalidateQueries({
                  queryKey: ["merchant-dashboard", activeProfileId]
                });
                if (onDeleted) {
                  await onDeleted();
                }
              } catch (e) {
                const msg = formatApiError(e);
                if (/PRODUCT_HAS_ACTIVE_ORDERS|commande/i.test(msg)) {
                  Alert.alert(t("merchant.products.deleteBlocked"));
                } else {
                  setError(msg);
                }
              } finally {
                setBusy(false);
              }
            })();
          }
        }
      ]
    );
  };

  if (!shopId && !productId) {
    if (meQ.isLoading && !propShopId) {
      return (
        <SafeAreaView style={styles.safe} testID="merchant-product-form-loading">
          <ActivityIndicator style={{ marginTop: 40 }} color={merchantColors.primary} />
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={styles.safe} testID="merchant-product-form-no-shop">
        <View style={[styles.emptyShop, { paddingBottom: bottomInset }]}>
          <Text style={styles.title}>{t("merchant.product.needShop")}</Text>
          {onNeedShop ? (
            <Pressable style={styles.btn} onPress={onNeedShop}>
              <Text style={styles.btnTx}>{t("merchant.onboarding.createShop")}</Text>
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} testID="merchant-product-form-screen">
      {mode === "stack" ? (
        <RefetchOnNavigationFocus onFocus={refetchCatalog} />
      ) : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: bottomInset }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <Text style={styles.title}>
            {productId
              ? t("merchant.product.editTitle")
              : mode === "onboarding"
                ? t("merchant.onboarding.productTitle")
                : t("merchant.product.title")}
          </Text>
          {isModeratedRemoved ? (
            <View style={styles.moderationBanner} testID="merchant-product-moderation-banner">
              <Text style={styles.moderationTitle}>
                {t("merchant.product.moderation.title")}
              </Text>
              {existingProduct?.moderationReason ? (
                <Text style={styles.moderationReason}>
                  {t("merchant.product.moderation.reason", {
                    reason: existingProduct.moderationReason
                  })}
                </Text>
              ) : null}
              <Text style={styles.moderationHint}>
                {resubmitBlocked
                  ? t("merchant.product.moderation.limitReached")
                  : t("merchant.product.moderation.hint")}
              </Text>
            </View>
          ) : null}
          {isResubmissionReview ? (
            <View style={styles.pendingBanner} testID="merchant-product-resubmission-banner">
              <Text style={styles.pendingTitle}>
                {t("merchant.products.status.resubmission_review")}
              </Text>
              <Text style={styles.pendingHint}>
                {t("merchant.product.moderation.pendingHint")}
              </Text>
            </View>
          ) : null}
          {shops.length > 1 && !productId ? (
            <View style={styles.shopPicker}>
              <Text style={styles.shopPickerLabel}>{t("merchant.product.selectShop")}</Text>
              <View style={styles.catRow}>
                {shops.map((shop) => (
                  <Pressable
                    key={shop.id}
                    style={[styles.chip, selectedShopId === shop.id && styles.chipOn]}
                    onPress={() => setSelectedShopId(shop.id)}
                  >
                    <Text>{shop.name}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          <MerchantProductPhotoGrid
            shopId={shopId}
            productId={productId}
            photoUrls={photoUrls}
            onChange={setPhotoUrls}
          />
          <FormField label={t("merchant.onboarding.productName")} required>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder={t("merchant.product.placeholders.name")}
              testID="merchant-product-form-name"
            />
          </FormField>
          <FormField label={t("merchant.onboarding.productPrice")} required>
            <TextInput
              style={styles.input}
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              placeholder={t("merchant.product.placeholders.price")}
              testID="merchant-product-form-price"
            />
          </FormField>
          <PlatformFeePreview
            breakdown={sellerFeeBreakdown}
            currency="XOF"
            unitLabelKey="platformFees.unitPerItem"
          />
          <FormField
            label={t("merchant.product.fields.unit")}
            hint={t("merchant.product.fields.unitHint")}
          >
            <View style={styles.catRow}>
              {MERCHANT_PRODUCT_UNIT_PRESETS.map((preset) => {
                const selected =
                  unitLabel.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <Pressable
                    key={preset}
                    style={[styles.chip, selected && styles.chipOn]}
                    onPress={() => setUnitLabel(preset)}
                    testID={`merchant-product-unit-${preset}`}
                  >
                    <Text>{preset}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={[styles.input, { marginTop: mobileSpacing.sm }]}
              value={unitLabel}
              onChangeText={setUnitLabel}
              placeholder={t("merchant.product.fields.unitPh")}
              testID="merchant-product-form-unit"
              autoCapitalize="none"
            />
          </FormField>
          <FormField
            label={t("merchant.product.stockLabel")}
            hint={t("merchant.product.stockHint")}
            required
          >
            <TextInput
              style={styles.input}
              value={stock}
              onChangeText={setStock}
              keyboardType="number-pad"
              placeholder={t("merchant.onboarding.productStock")}
              testID="merchant-product-form-stock"
            />
          </FormField>
          <FormField label={t("merchant.product.descriptionPh")}>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={description}
              onChangeText={setDescription}
              placeholder={t("merchant.product.placeholders.description")}
              multiline
            />
          </FormField>
          <FormField label={t("merchant.product.categoryLabel")} required>
            {catsQ.isLoading ? (
              <ActivityIndicator color={merchantColors.primary} />
            ) : (catsQ.data ?? []).length === 0 ? (
              <Text style={styles.warn}>{t("merchant.product.errors.noCategories")}</Text>
            ) : (
              <View style={styles.catRow}>
                {(catsQ.data ?? []).map((c) => (
                  <Pressable
                    key={c.id}
                    style={[styles.chip, categoryId === c.id && styles.chipOn]}
                    onPress={() => {
                      setCategoryId(c.id);
                      setExtras({});
                    }}
                    testID={`merchant-product-category-${c.slug}`}
                  >
                    <Text>{c.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </FormField>
          {extraFields.map((field) => (
            <TextInput
              key={field.key}
              style={[styles.input, field.multiline && styles.multiline]}
              value={extras[field.key] ?? ""}
              onChangeText={(v) => setExtras((prev) => ({ ...prev, [field.key]: v }))}
              placeholder={field.placeholderKey ? t(field.placeholderKey) : t(field.labelKey)}
              multiline={field.multiline}
            />
          ))}
          <Pressable
            style={styles.btn}
            onPress={() =>
              handleSubmit(
                mode === "onboarding" && allowPublish && !hidePublish
                  ? "publish"
                  : "save"
              )
            }
            disabled={busy}
            testID="merchant-product-form-save"
          >
            {busy ? (
              <ActivityIndicator color={mobileColors.background} />
            ) : (
              <Text style={styles.btnTx}>
                {productId
                  ? t("merchant.product.save")
                  : mode === "onboarding" && allowPublish && !hidePublish
                    ? t("merchant.product.saveAndPublish")
                    : t("merchant.onboarding.createProduct")}
              </Text>
            )}
          </Pressable>
          {mode === "stack" && !hidePublish ? (
            <Pressable
              style={styles.btnSecondary}
              onPress={() => handleSubmit("publish")}
              disabled={busy}
              testID="merchant-product-form-save-publish"
            >
              <Text style={styles.btnTx}>{t("merchant.product.saveAndPublish")}</Text>
            </Pressable>
          ) : null}
          {canResubmit ? (
            <Pressable
              style={styles.btnResubmit}
              onPress={() => handleSubmit("resubmit")}
              disabled={busy}
              testID="merchant-product-form-resubmit"
            >
              <Text style={styles.btnTx}>
                {t("merchant.product.moderation.resubmit")}
              </Text>
            </Pressable>
          ) : null}
          {mode === "stack" && productId ? (
            <Pressable
              style={styles.btnDanger}
              onPress={handleDelete}
              disabled={busy}
              testID="merchant-product-form-delete"
            >
              <Text style={styles.btnTx}>{t("merchant.products.delete")}</Text>
            </Pressable>
          ) : null}
          {mode === "onboarding" && onSkip ? (
            <Pressable
              style={styles.skip}
              onPress={onSkip}
              disabled={busy}
              testID="merchant-onboarding-skip-product"
            >
              <Text style={styles.skipTx}>{t("merchant.onboarding.skip")}</Text>
            </Pressable>
          ) : null}
          {error ? (
            <Text style={styles.err} testID="merchant-product-form-error">
              {error}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function FormField({
  label,
  hint,
  required = false,
  children
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={styles.required}> *</Text> : null}
      </Text>
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: mobileColors.background },
  flex: { flex: 1 },
  emptyShop: {
    flex: 1,
    justifyContent: "center",
    padding: mobileSpacing.lg,
    gap: mobileSpacing.lg
  },
  body: { padding: mobileSpacing.lg, gap: mobileSpacing.md },
  field: { gap: mobileSpacing.xs },
  fieldLabel: { fontSize: mobileFontSize.md, fontWeight: "700", color: merchantColors.textPrimary },
  fieldHint: { fontSize: mobileFontSize.sm, color: merchantColors.textSecondary, marginBottom: 2 },
  required: { color: merchantColors.danger },
  warn: { color: merchantColors.warning, fontSize: mobileFontSize.sm },
  title: { fontSize: mobileFontSize.xl, fontWeight: "700" },
  moderationBanner: {
    backgroundColor: merchantColors.warnBannerBg,
    borderRadius: mobileRadius.md,
    padding: mobileSpacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: merchantColors.warning
  },
  moderationTitle: { fontWeight: "700", color: merchantColors.amberText, fontSize: mobileFontSize.md },
  moderationReason: { color: merchantColors.amberTextDeep, fontSize: mobileFontSize.sm, lineHeight: 18 },
  moderationHint: { color: merchantColors.amberText, fontSize: mobileFontSize.sm, lineHeight: 17 },
  pendingBanner: {
    backgroundColor: merchantColors.blueSoftBg,
    borderRadius: mobileRadius.md,
    padding: mobileSpacing.md,
    gap: 4,
    borderWidth: 1,
    borderColor: merchantColors.blueText
  },
  pendingTitle: { fontWeight: "700", color: merchantColors.blueTextDeep, fontSize: mobileFontSize.md },
  pendingHint: { color: merchantColors.blueText, fontSize: mobileFontSize.sm, lineHeight: 17 },
  input: {
    borderWidth: 1,
    borderColor: mobileColors.border,
    borderRadius: mobileRadius.md,
    padding: mobileSpacing.md,
    backgroundColor: mobileColors.background
  },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  catRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: semantic.border,
    backgroundColor: semantic.surface
  },
  chipOn: {
    backgroundColor: merchantColors.primaryLight,
    borderColor: merchantColors.primary
  },
  shopPicker: { gap: mobileSpacing.xs },
  shopPickerLabel: { fontWeight: "600", color: merchantColors.textSecondary, fontSize: mobileFontSize.sm },
  btn: {
    minHeight: controlHeight.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: merchantColors.primary
  },
  btnSecondary: {
    backgroundColor: merchantColors.success,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnResubmit: {
    backgroundColor: marketplaceColors.pending,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnDanger: {
    backgroundColor: merchantColors.danger,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnTx: {
    ...typography.section,
    color: merchantColors.onPrimary
  },
  skip: { padding: mobileSpacing.md, alignItems: "center" },
  skipTx: { color: merchantColors.primary, fontWeight: "600" },
  err: { color: mobileColors.error }
});
