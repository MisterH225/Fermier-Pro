import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";

/** Nom d'icône Ionicons — variante « -outline » de préférence. */
export type KitIconName = ComponentProps<typeof Ionicons>["name"];

export type KitTone = "success" | "warning" | "danger" | "info" | "neutral";
