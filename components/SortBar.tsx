import React from "react";
import { View, StyleSheet, Pressable, Text, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors, { Brand } from "@/constants/colors";
import { SortOption } from "@/lib/media";

interface SortBarProps {
  activeSort: SortOption;
  onSortChange: (sort: SortOption) => void;
}

const sortOptions: { key: SortOption; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "newest", label: "Newest", icon: "time" },
  { key: "oldest", label: "Oldest", icon: "hourglass" },
  { key: "largest", label: "Largest", icon: "arrow-up-circle" },
  { key: "smallest", label: "Smallest", icon: "arrow-down-circle" },
];

export default function SortBar({ activeSort, onSortChange }: SortBarProps) {
  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Ionicons name="swap-vertical" size={14} color={Brand.mutedInk} />
        <Text style={styles.label}>Sort by</Text>
      </View>
      <View style={styles.optionsRow}>
        {sortOptions.map((option) => {
          const isActive = activeSort === option.key;
          return (
            <Pressable
              key={option.key}
              onPress={() => {
                if (Platform.OS !== "web") Haptics.selectionAsync();
                onSortChange(option.key);
              }}
              style={[styles.sortButton, isActive && styles.sortButtonActive]}
              testID={`sort-${option.key}`}
            >
              <Ionicons
                name={option.icon}
                size={13}
                color={isActive ? Colors.white : Brand.ink}
              />
              <Text style={[styles.sortLabel, isActive && styles.sortLabelActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 2,
    paddingVertical: 2,
    gap: 6,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  label: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Brand.mutedInk,
  },
  optionsRow: {
    flexDirection: "row",
    gap: 6,
    flexWrap: "wrap",
  },
  sortButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: Brand.lavender,
    gap: 4,
  },
  sortButtonActive: {
    backgroundColor: Brand.purple,
  },
  sortLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Brand.ink,
  },
  sortLabelActive: {
    color: Colors.white,
  },
});
