import React from "react";
import { View, StyleSheet, Text, Pressable, Platform, FlatList } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { DuplicateGroup, MediaAssetInfo, formatFileSize } from "@/lib/media";

interface Props {
  group: DuplicateGroup;
  selectedToDelete: Set<string>;
  onToggleAsset: (assetId: string) => void;
  onSetKeep: (groupId: string, assetId: string) => void;
  onDeleteOthers: (group: DuplicateGroup) => void;
  onDeleteAll: (group: DuplicateGroup) => void;
  onOpenViewer: (group: DuplicateGroup, index: number) => void;
}

export default function DuplicateGroupCard({
  group,
  selectedToDelete,
  onToggleAsset,
  onSetKeep,
  onDeleteOthers,
  onDeleteAll,
  onOpenViewer,
}: Props) {
  const [selectMode, setSelectMode] = React.useState(false);

  const reasonLabel =
    group.reason === "burst"
      ? "Burst / similar shots"
      : group.reason === "exact-copy"
        ? "Exact copies"
        : "Visually similar";

  const toggleSelectMode = () => {
    if (Platform.OS !== "web") Haptics.selectionAsync();
    setSelectMode((m) => !m);
  };

  return (
    <View style={styles.container} testID={`duplicate-group-${group.id}`}>
      <View style={styles.header}>
        <View style={styles.badge}>
          <Ionicons
            name={
              group.reason === "burst"
                ? "copy-outline"
                : group.reason === "exact-copy"
                  ? "duplicate-outline"
                  : "images-outline"
            }
            size={12}
            color={Colors.primary}
          />
          <Text style={styles.badgeText}>{reasonLabel}</Text>
        </View>
        <Text style={styles.countText}>
          {group.assets.length} photos · save {formatFileSize(group.potentialSavings)}
        </Text>
      </View>

      <FlatList
        horizontal
        data={group.assets}
        extraData={selectedToDelete}
        keyExtractor={(asset) => asset.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.thumbsRow}
        initialNumToRender={5}
        maxToRenderPerBatch={5}
        windowSize={3}
        renderItem={({ item: asset, index }) => (
          <DuplicateThumb
            asset={asset}
            isKeep={asset.id === group.recommendedKeepId}
            willDelete={selectedToDelete.has(asset.id)}
            selectMode={selectMode}
            onTap={() =>
              selectMode ? onToggleAsset(asset.id) : onOpenViewer(group, index)
            }
            onLongPress={() => onSetKeep(group.id, asset.id)}
          />
        )}
      />

      <Text style={styles.hint}>
        {selectMode
          ? "Tap photos to mark them for deletion · Long-press to keep"
          : "Tap a photo to compare full-screen · Long-press to keep"}
      </Text>

      <View style={styles.actionsRow}>
        <Pressable
          style={[styles.modeBtn, selectMode && styles.modeBtnActive]}
          onPress={toggleSelectMode}
          testID={`toggle-select-${group.id}`}
        >
          <Ionicons
            name={selectMode ? "checkmark-done" : "checkmark-circle-outline"}
            size={18}
            color={selectMode ? Colors.white : Colors.primary}
          />
        </Pressable>
        <Pressable
          style={styles.keepBtn}
          onPress={() => {
            if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onDeleteOthers(group);
          }}
          testID={`delete-others-${group.id}`}
        >
          <Ionicons name="star" size={14} color={Colors.white} />
          <Text style={styles.keepBtnText}>Keep 1</Text>
        </Pressable>
        <Pressable
          style={styles.deleteAllBtn}
          onPress={() => {
            if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onDeleteAll(group);
          }}
          testID={`delete-all-${group.id}`}
        >
          <Ionicons name="trash" size={14} color={Colors.danger} />
          <Text style={styles.deleteAllBtnText}>Delete all</Text>
        </Pressable>
      </View>
    </View>
  );
}

function DuplicateThumb({
  asset,
  isKeep,
  willDelete,
  selectMode,
  onTap,
  onLongPress,
}: {
  asset: MediaAssetInfo;
  isKeep: boolean;
  willDelete: boolean;
  selectMode: boolean;
  onTap: () => void;
  onLongPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        if (Platform.OS !== "web") Haptics.selectionAsync();
        onTap();
      }}
      onLongPress={() => {
        if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onLongPress();
      }}
      style={styles.thumbWrap}
      testID={`duplicate-thumb-${asset.id}`}
    >
      <Image
        source={{ uri: asset.uri }}
        style={styles.thumb}
        contentFit="cover"
        recyclingKey={asset.id}
      />
      {isKeep && (
        <View style={styles.keepBadge}>
          <Ionicons name="star" size={10} color={Colors.white} />
          <Text style={styles.keepBadgeText}>Keep</Text>
        </View>
      )}
      {willDelete && (
        <View style={styles.deleteOverlay}>
          <View style={styles.deleteIcon}>
            <Ionicons name="trash" size={16} color={Colors.white} />
          </View>
        </View>
      )}
      {selectMode && !isKeep && !willDelete && (
        <View style={styles.selectCircle} />
      )}
      <View style={styles.sizeLabel}>
        <Text style={styles.sizeText}>
          {asset.fileSize > 0 ? formatFileSize(asset.fileSize) : "..."}
        </Text>
      </View>
      {isKeep && <View style={styles.keepBorder} />}
      {willDelete && <View style={styles.deleteBorder} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    gap: 8,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0, 201, 167, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontFamily: "Inter_500Medium",
    fontSize: 10,
    color: Colors.primary,
  },
  countText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Colors.textSecondary,
    flexShrink: 1,
    textAlign: "right",
  },
  thumbsRow: {
    flexDirection: "row",
    gap: 6,
    paddingRight: 6,
  },
  thumbWrap: {
    width: 88,
    height: 88,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: Colors.surfaceLight,
  },
  thumb: {
    width: "100%",
    height: "100%",
  },
  keepBadge: {
    position: "absolute",
    top: 4,
    left: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: Colors.primary,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  keepBadgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 9,
    color: Colors.white,
  },
  deleteOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(255, 71, 87, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  selectCircle: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: Colors.white,
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  sizeLabel: {
    position: "absolute",
    bottom: 3,
    right: 3,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  sizeText: {
    fontFamily: "Inter_500Medium",
    fontSize: 9,
    color: Colors.white,
  },
  keepBorder: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: Colors.primary,
    borderRadius: 8,
  },
  deleteBorder: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: Colors.danger,
    borderRadius: 8,
  },
  hint: {
    marginTop: 8,
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textMuted,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    alignItems: "stretch",
  },
  modeBtn: {
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: "transparent",
  },
  modeBtnActive: {
    backgroundColor: Colors.primary,
  },
  keepBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Colors.primary,
    paddingVertical: 10,
    borderRadius: 10,
  },
  keepBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.white,
  },
  deleteAllBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: Colors.danger,
    paddingVertical: 10,
    borderRadius: 10,
  },
  deleteAllBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.danger,
  },
});
