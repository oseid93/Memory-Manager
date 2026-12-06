import React from "react";
import { View, StyleSheet, Text } from "react-native";
import Colors from "@/constants/colors";
import { formatFileSize } from "@/lib/media";

interface StorageSummaryProps {
  loadedItems: number;
  totalSize: number;
}

export default function StorageSummary({
  loadedItems,
  totalSize,
}: StorageSummaryProps) {
  return (
    <View style={styles.container}>
      <View style={styles.mainStat}>
        <Text style={styles.totalSize}>
          {totalSize > 0 ? formatFileSize(totalSize) : "—"}
        </Text>
        <Text style={styles.totalLabel}>
          {loadedItems ? `estimated size of ${loadedItems.toLocaleString()} loaded items` : "no loaded items to estimate"}
        </Text>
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
    marginBottom: 0,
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
});
