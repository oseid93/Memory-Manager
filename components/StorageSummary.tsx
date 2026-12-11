import React from "react";
import { View, StyleSheet, Text, Pressable, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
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
  activeColor: string;
  bgColor: string;
}[] = [
  { key: "all", label: "All", icon: "albums", activeColor: Colors.warning, bgColor: "rgba(255, 165, 2, 0.15)" },
  { key: "photo", label: "Photos", icon: "image", activeColor: Colors.primary, bgColor: "rgba(0, 201, 167, 0.15)" },
  { key: "video", label: "Videos", icon: "videocam", activeColor: Colors.accent, bgColor: "rgba(255, 107, 107, 0.15)" },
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
                    { backgroundColor: isActive ? item.activeColor : item.bgColor },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={16}
                    color={isActive ? Colors.white : item.activeColor}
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
    borderColor: "#DCE4EE",
  },
  mainStat: {
    alignItems: "center",
    marginBottom: 8,
  },
  totalSize: {
    fontFamily: "Inter_700Bold",
    fontSize: 23,
    color: Colors.background,
  },
  totalLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: "#52637F",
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
    backgroundColor: "rgba(0, 201, 167, 0.1)",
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
    color: Colors.background,
  },
  statValueActive: {
    color: Colors.primary,
  },
  statLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: "#52637F",
  },
  statLabelActive: {
    color: Colors.primary,
  },
  divider: {
    width: 1,
    height: 40,
    backgroundColor: "#DCE4EE",
  },
});
