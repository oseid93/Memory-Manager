import React from "react";
import { View, StyleSheet, Text, Pressable, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors, { Brand } from "@/constants/colors";
import { formatFileSize, MediaFilter } from "@/lib/media";

interface StorageSummaryProps {
  totalItems: number | null;
  loadedItems: number;
  totalSize: number;
  photoCount: number | null;
  videoCount: number | null;
  activeFilter: MediaFilter;
  onFilterChange: (filter: MediaFilter) => void;
}

const filterItems: {
  key: MediaFilter;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "all", label: "All", icon: "albums" },
  { key: "photo", label: "Photos", icon: "image" },
  { key: "video", label: "Videos", icon: "videocam" },
];

export default function StorageSummary({
  totalItems,
  loadedItems,
  totalSize,
  photoCount,
  videoCount,
  activeFilter,
  onFilterChange,
}: StorageSummaryProps) {
  const counts: Record<MediaFilter, number | null> = {
    all: totalItems,
    photo: photoCount,
    video: videoCount,
  };

  return (
    <View style={styles.container}>
      <View style={styles.mainStat}>
        <Text style={styles.totalSize}>
          {totalSize > 0 ? formatFileSize(totalSize) : "—"}
        </Text>
        <Text style={styles.totalLabel}>
          {loadedItems
            ? `estimated size of ${loadedItems.toLocaleString()} loaded items`
            : "no loaded items to estimate"}
        </Text>
      </View>

      <View style={styles.statsRow}>
        {filterItems.map((item, index) => {
          const isActive = activeFilter === item.key;
          return (
            <React.Fragment key={item.key}>
              {index > 0 && <View style={styles.divider} />}
              <Pressable
                style={[styles.stat, isActive && styles.statActive]}
                onPress={() => {
                  if (Platform.OS !== "web") {
                    Haptics.selectionAsync();
                  }
                  onFilterChange(item.key);
                }}
                testID={`filter-${item.key}`}
              >
                <View
                  style={[
                    styles.statIcon,
                    { backgroundColor: isActive ? Brand.purple : Brand.lavender },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={16}
                    color={isActive ? Colors.white : Brand.purple}
                  />
                </View>
                <Text style={[styles.statValue, isActive && styles.statValueActive]}>
                  {counts[item.key]?.toLocaleString() ?? "—"}
                </Text>
                <Text style={[styles.statLabel, isActive && styles.statLabelActive]}>
                  {item.label}
                </Text>
              </Pressable>
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  mainStat: {
    alignItems: "center",
    marginBottom: 8,
  },
  totalSize: {
    fontFamily: "Inter_700Bold",
    fontSize: 23,
    color: Brand.purple,
  },
  totalLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Brand.mutedInk,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  stat: {
    flex: 1,
    alignItems: "center",
    gap: 3,
    paddingVertical: 5,
    borderRadius: 12,
  },
  statActive: {
    backgroundColor: Brand.lavenderSurface,
  },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: Brand.ink,
  },
  statValueActive: {
    color: Brand.purple,
  },
  statLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Brand.mutedInk,
  },
  statLabelActive: {
    color: Brand.purple,
  },
  divider: {
    width: 1,
    height: 40,
    backgroundColor: Brand.border,
  },
});
