import React, { useCallback, useState } from "react";
import { View, StyleSheet, Pressable, Text, Platform } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { MediaAssetInfo, formatFileSize, formatDuration } from "@/lib/media";

interface MediaThumbnailProps {
  asset: MediaAssetInfo;
  isSelected: boolean;
  selectMode: boolean;
  onPress: (asset: MediaAssetInfo) => void;
  onLongPress: (asset: MediaAssetInfo) => void;
  size: number;
  reduceMotion: boolean;
}

function MediaThumbnail({
  asset,
  isSelected,
  selectMode,
  onPress,
  onLongPress,
  size,
  reduceMotion,
}: MediaThumbnailProps) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const handlePress = useCallback(() => {
    if (selectMode) {
      if (Platform.OS !== "web") {
        Haptics.selectionAsync();
      }
    }
    onPress(asset);
  }, [asset, selectMode, onPress]);

  // Stays attached in select mode: removing it mid-press makes React Native
  // treat the finger lifting as a tap, which deselects the item.
  const handleLongPress = useCallback(() => {
    if (selectMode) return;
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    onLongPress(asset);
  }, [asset, selectMode, onLongPress]);

  const isVideo = asset.mediaType === "video";

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      style={({ pressed }) => [
        styles.container,
        { width: size, height: size },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={isVideo && !selectMode ? `Open video preview, ${asset.filename}` : asset.filename}
      accessibilityState={selectMode ? { selected: isSelected } : undefined}
      testID={`media-thumbnail-${asset.id}`}
    >
      <View style={styles.thumbnailPlaceholder} pointerEvents="none" accessible={false}>
        <View style={styles.placeholderIcon}>
          <Ionicons name={isVideo ? "videocam-outline" : "image-outline"} size={19} color={Colors.textSecondary} />
        </View>
        {(failedUri === asset.uri || !asset.uri) && (
          <Text style={styles.previewUnavailableText}>Preview unavailable</Text>
        )}
      </View>
      {asset.uri && failedUri !== asset.uri ? (
        <Image
          source={asset.uri}
          style={styles.image}
          contentFit="cover"
          autoplay={false}
          cachePolicy="disk"
          allowDownscaling
          enforceEarlyResizing
          recyclingKey={asset.id}
          transition={reduceMotion ? 0 : 160}
          onError={() => setFailedUri(asset.uri)}
        />
      ) : null}

      {isVideo && (
        <View style={styles.videoBadge}>
          <Text style={styles.durationText}>
            {formatDuration(asset.duration)}
          </Text>
        </View>
      )}

      <View style={styles.sizeLabel}>
        <Text style={styles.sizeText}>
          {asset.fileSize > 0 ? formatFileSize(asset.fileSize) : "..."}
        </Text>
      </View>

      {selectMode && (
        <View style={styles.selectOverlay}>
          <View
            style={[
              styles.checkbox,
              isSelected && styles.checkboxSelected,
            ]}
          >
            {isSelected && (
              <Ionicons name="checkmark" size={14} color={Colors.white} />
            )}
          </View>
        </View>
      )}

      {isSelected && <View style={styles.selectedBorder} />}
    </Pressable>
  );
}

export default React.memo(MediaThumbnail);

const styles = StyleSheet.create({
  thumbnailPlaceholder: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 5 },
  placeholderIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.surfaceLight,
  },
  previewUnavailableText: { color: Colors.textMuted, fontSize: 10, textAlign: "center" },
  container: {
    margin: 1,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: Colors.surface,
  },
  pressed: {
    opacity: 0.8,
  },
  image: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "transparent",
  },
  videoBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    gap: 3,
  },
  durationText: {
    fontFamily: "Inter_500Medium",
    fontSize: 10,
    color: Colors.white,
  },
  sizeLabel: {
    position: "absolute",
    bottom: 4,
    right: 4,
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
  selectOverlay: {
    position: "absolute",
    top: 6,
    right: 6,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Colors.white,
    backgroundColor: "rgba(0,0,0,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  selectedBorder: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: Colors.primary,
    borderRadius: 4,
  },
});
