import { Ionicons } from "@expo/vector-icons";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { iconSize, semantic, shapeRadius, spacing, typography } from "../../theme/tokens";

type ToastTone = "success" | "info";
type ToastState = { message: string; tone: ToastTone } | null;
type ToastApi = { show: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastApi | null>(null);

/** Message court en bas d'écran (« Pesée enregistrée »), 2,5 s. Pas pour les erreurs : `Note`. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((message: string, tone: ToastTone = "success") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ message, tone });
    AccessibilityInfo.announceForAccessibility(message);
    timer.current = setTimeout(() => setToast(null), 2500);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <View pointerEvents="none" style={[styles.toast, { bottom: insets.bottom + 96 }]}>
          <Ionicons
            name={toast.tone === "success" ? "checkmark-circle-outline" : "information-circle-outline"}
            size={iconSize.md}
            color={toast.tone === "success" ? semantic.status.success.vivid : semantic.inverse.textMuted}
          />
          <Text style={styles.text}>{toast.message}</Text>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

/** `useToast().show("Pesée enregistrée")`. Sans `ToastProvider` monté, ne fait rien. */
export function useToast(): ToastApi {
  return useContext(ToastContext) ?? NOOP;
}

const NOOP: ToastApi = { show: () => undefined };

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: semantic.inverse.surface,
    borderRadius: shapeRadius.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md
  },
  text: { flex: 1, ...typography.body, color: semantic.inverse.text }
});
