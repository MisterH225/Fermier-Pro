import { BlurView } from "expo-blur";
import { useEffect, useRef } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme
} from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { mobileColors, mobileRadius, mobileSpacing, mobileTypography, mobileFontSize } from "../../theme/mobileTheme";
import type { SuccessModalPayload } from "../../context/ModalContext";
import { semantic } from "../../theme/tokens";

type SuccessModalProps = {
  visible: boolean;
  payload: SuccessModalPayload;
  onClose: () => void;
};

export function SuccessModal({ visible, payload, onClose }: SuccessModalProps) {
  const { t } = useTranslation();
  const scheme = useColorScheme();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible || !payload.autoDismissMs) {
      return;
    }
    timer.current = setTimeout(() => {
      onClose();
    }, payload.autoDismissMs);
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, [visible, payload.autoDismissMs, onClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <BlurView
            intensity={scheme === "dark" ? 55 : 70}
            tint={scheme === "dark" ? "dark" : "light"}
            style={StyleSheet.absoluteFill}
          />
        </Pressable>
        <View style={styles.centerLayer} pointerEvents="box-none">
          <View style={styles.card} testID="success-modal">
            <View style={styles.seal}>
              <Ionicons name="checkmark" size={36} color={semantic.status.success.text} />
            </View>
            <Text style={styles.title}>
              {payload.title ?? t("modals.success.title")}
            </Text>
            <Text style={styles.subtitle}>{payload.message}</Text>
            {payload.detail ? (
              <Text style={styles.detail} testID="success-modal-detail">
                {payload.detail}
              </Text>
            ) : null}
            <Pressable
              style={styles.btn}
              onPress={onClose}
              accessibilityRole="button"
            >
              <Text style={styles.btnTx}>{t("modals.success.done")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  centerLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    padding: mobileSpacing.lg
  },
  card: {
    width: "88%",
    maxWidth: 400,
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.xl,
    padding: mobileSpacing.xl,
    alignItems: "center",
    shadowColor: mobileColors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 12
  },
  seal: {
    width: 88,
    height: 88,
    borderRadius: mobileRadius.xl,
    backgroundColor: semantic.status.success.soft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: mobileSpacing.lg
  },
  title: {
    fontSize: mobileFontSize.xl,
    fontWeight: "800",
    color: mobileColors.textPrimary,
    textAlign: "center",
    marginBottom: mobileSpacing.sm
  },
  subtitle: {
    ...mobileTypography.body,
    color: semantic.textSubtle,
    textAlign: "center",
    marginBottom: mobileSpacing.sm
  },
  detail: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary,
    textAlign: "center",
    marginBottom: mobileSpacing.xl,
    lineHeight: 20
  },
  btn: {
    width: "100%",
    backgroundColor: semantic.inverse.surface,
    borderRadius: mobileRadius.md,
    paddingVertical: mobileSpacing.md,
    alignItems: "center"
  },
  btnTx: {
    color: mobileColors.onAccent,
    fontWeight: "700",
    fontSize: mobileFontSize.lg
  }
});
