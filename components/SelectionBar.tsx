import React from "react";
import { View, StyleSheet, Pressable, Text, Platform, type LayoutChangeEvent } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { formatFileSize } from "@/lib/media";

interface SelectionBarProps {
  selectedCount: number;
  totalSize: number;
  selectedPhotoCount: number;
  onDelete: () => void;
  onCompress: () => void;
  onSelectAll: () => void;
  onCancel: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  allSelected: boolean;
}

type ActionProps = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  testID: string;
  disabled?: boolean;
  destructive?: boolean;
};

function SelectionAction({ label, icon, onPress, testID, disabled = false, destructive = false }: ActionProps) {
  const tint = disabled ? Colors.textSecondary : destructive ? Colors.dangerLight : Colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.action,
        destructive && !disabled && styles.destructive,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={21} color={tint} accessible={false} />
      <Text style={[styles.actionLabel, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

export default function SelectionBar({
  selectedCount, totalSize, selectedPhotoCount, onDelete, onCompress,
  onSelectAll, onCancel, onLayout, allSelected,
}: SelectionBarProps) {
  const insets = useSafeAreaInsets();
  const feedback = (action: () => void, impact?: Haptics.ImpactFeedbackStyle) => () => {
    if (Platform.OS !== "web") {
      const result = impact ? Haptics.impactAsync(impact) : Haptics.selectionAsync();
      void result.catch(() => {});
    }
    action();
  };

  return (
    <View onLayout={onLayout} style={[
      styles.container,
      {
        paddingBottom: Math.max(insets.bottom, 12),
        paddingStart: Math.max(insets.left, 12),
        paddingEnd: Math.max(insets.right, 12),
      },
    ]}>
      <View style={styles.header}>
        <View style={styles.summary}>
          <Text accessibilityLiveRegion="polite" style={styles.countText}>{selectedCount.toLocaleString()} selected</Text>
          {totalSize > 0 && <Text style={styles.sizeText}>{formatFileSize(totalSize)}</Text>}
        </View>
        <Pressable accessibilityRole="button" onPress={feedback(onCancel)} style={styles.done} testID="cancel-selection">
          <Text style={styles.doneLabel}>Done</Text>
        </Pressable>
      </View>
      <View style={styles.actionsRow}>
        <SelectionAction label={allSelected ? "Deselect all" : "Select all"}
          icon={allSelected ? "checkbox" : "checkbox-outline"} onPress={feedback(onSelectAll)} testID="select-all" />
        <SelectionAction label="Compress" icon="contract-outline" testID="compress-selected"
          onPress={feedback(onCompress, Haptics.ImpactFeedbackStyle.Medium)} disabled={selectedPhotoCount === 0} />
        <SelectionAction label="Delete" icon="trash-outline" testID="delete-selected" destructive
          onPress={feedback(onDelete, Haptics.ImpactFeedbackStyle.Heavy)} disabled={selectedCount === 0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 6,
    gap: 8,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44, paddingStart: 4 },
  summary: { flex: 1, minWidth: 0, gap: 2 },
  countText: { fontFamily: "Inter_600SemiBold", fontSize: 16, color: Colors.text },
  sizeText: { fontFamily: "Inter_500Medium", fontSize: 13, color: Colors.textSecondary },
  done: { minHeight: 44, minWidth: 54, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  doneLabel: { color: Colors.primary, fontWeight: "600", fontSize: 16 },
  actionsRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  action: {
    flex: 1,
    minWidth: 0,
    minHeight: 60,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.surfaceLight,
    gap: 4,
    paddingHorizontal: 4,
    paddingVertical: 7,
    borderRadius: 15,
  },
  actionLabel: { alignSelf: "stretch", textAlign: "center", fontFamily: "Inter_600SemiBold", fontSize: 12 },
  destructive: { backgroundColor: "rgba(255, 71, 87, 0.12)" },
  disabled: { backgroundColor: Colors.surface },
  pressed: { opacity: 0.68 },
});
