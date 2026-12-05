import React, { useRef, useCallback } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  Text,
  Alert,
  FlatList,
  useWindowDimensions,
  StatusBar,
  Platform,
  ActivityIndicator,
} from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openGalleryVideo, type GalleryVideoState } from "@/lib/gallery-video";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { MediaAssetInfo, formatFileSize, formatDuration, CompressionPreset } from "@/lib/media";
import CompressSheet from "@/components/CompressSheet";

interface MediaViewerProps {
  assets: MediaAssetInfo[];
  initialIndex: number;
  onClose: () => void;
  onDelete?: (asset: MediaAssetInfo) => void;
  onCompress?: (asset: MediaAssetInfo, preset: CompressionPreset) => void;
  /** When provided, shows a "Keep" action to pick the keeper for a duplicate group. */
  keepId?: string;
  onSetKeep?: (asset: MediaAssetInfo) => void;
}

const ActiveIndexContext = React.createContext(0);

export default function MediaViewer({ assets, initialIndex, onClose, onDelete, onCompress, keepId, onSetKeep }: MediaViewerProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = React.useState(initialIndex);
  const [showCompressSheet, setShowCompressSheet] = React.useState(false);
  const [bottomBarHeight, setBottomBarHeight] = React.useState(0);
  const flatListRef = useRef<FlatList>(null);

  const currentAsset = assets[currentIndex] || assets[0];
  const isVideo = currentAsset?.mediaType === "video";
  const isPhoto = currentAsset?.mediaType === "photo";

  const handleCompressPress = () => {
    if (Platform.OS !== "web") Haptics.selectionAsync();
    setShowCompressSheet(true);
  };

  const handleCompressConfirm = (preset: CompressionPreset) => {
    setShowCompressSheet(false);
    onCompress?.(currentAsset, preset);
  };

  const isKeeper = !!keepId && currentAsset?.id === keepId;

  const handleSetKeep = () => {
    if (!onSetKeep || isKeeper) return;
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    onSetKeep(currentAsset);
  };

  const handleDelete = () => {
    if (!onDelete) return;
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    Alert.alert(
      "Delete File",
      `Are you sure you want to delete "${currentAsset.filename}"? This action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => onDelete(currentAsset),
        },
      ]
    );
  };

  const handleSwipePosition = useCallback(
    (event: any) => {
      const offsetX = event.nativeEvent.contentOffset.x;
      const nextIndex = Math.max(
        0,
        Math.min(assets.length - 1, Math.round(offsetX / width))
      );
      setCurrentIndex(nextIndex);
    },
    [assets.length, width]
  );

  const renderItem = useCallback(({ item, index }: { item: MediaAssetInfo; index: number }) => (
    <MediaPage
      item={item}
      index={index}
      width={width}
      height={height}
      topInset={insets.top}
      bottomBarHeight={bottomBarHeight}
    />
  ), [width, height, insets.top, bottomBarHeight]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ActiveIndexContext.Provider value={currentIndex}>
        <FlatList
          ref={flatListRef}
          data={assets}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, index) => ({
            length: width,
            offset: width * index,
            index,
          })}
          onScroll={handleSwipePosition}
          scrollEventThrottle={16}
          removeClippedSubviews={Platform.OS === "android"}
          maxToRenderPerBatch={3}
          windowSize={3}
        />
      </ActiveIndexContext.Provider>

      <View
        style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}
        onLayout={(e) => setBottomBarHeight(e.nativeEvent.layout.height)}
      >
        <View style={styles.infoSection}>
          <Text style={styles.filename} numberOfLines={1}>{currentAsset.filename}</Text>
          <View style={styles.infoRow}>
            {isVideo && (
              <View style={styles.infoBadge}>
                <Ionicons name="time-outline" size={12} color={Colors.textSecondary} />
                <Text style={styles.infoText}>{formatDuration(currentAsset.duration)}</Text>
              </View>
            )}
            <View style={styles.infoBadge}>
              <Ionicons name="resize-outline" size={12} color={Colors.textSecondary} />
              <Text style={styles.infoText}>{currentAsset.width} × {currentAsset.height}</Text>
            </View>
            {currentAsset.fileSize > 0 && (
              <View style={styles.infoBadge}>
                <Ionicons name="document-outline" size={12} color={Colors.textSecondary} />
                <Text style={styles.infoText}>{formatFileSize(currentAsset.fileSize)}</Text>
              </View>
            )}
            <View style={styles.infoBadge}>
              <Text style={styles.infoText}>{currentIndex + 1} / {assets.length}</Text>
            </View>
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            style={styles.actionButton}
            onPress={onClose}
            testID="close-viewer"
          >
            <View style={styles.actionCircle}>
              <Ionicons name="close" size={24} color={Colors.white} />
            </View>
            <Text style={styles.actionLabel}>Close</Text>
          </Pressable>

          {onSetKeep && (
            <Pressable
              style={styles.actionButton}
              onPress={handleSetKeep}
              disabled={isKeeper}
              testID="keep-viewer"
            >
              <View style={[styles.actionCircle, isKeeper ? styles.keeperCircle : styles.keepCircle]}>
                <Ionicons name={isKeeper ? "star" : "star-outline"} size={22} color={Colors.white} />
              </View>
              <Text style={[styles.actionLabel, styles.keepLabel]}>
                {isKeeper ? "Keeping" : "Keep this"}
              </Text>
            </Pressable>
          )}

          {isPhoto && onCompress && (
            <Pressable
              style={styles.actionButton}
              onPress={handleCompressPress}
              testID="compress-viewer"
            >
              <View style={[styles.actionCircle, styles.compressCircle]}>
                <Ionicons name="contract-outline" size={22} color={Colors.white} />
              </View>
              <Text style={[styles.actionLabel, styles.compressLabel]}>Compress</Text>
            </Pressable>
          )}

          {onDelete && (
            <Pressable
              style={styles.actionButton}
              onPress={handleDelete}
              testID="delete-viewer"
            >
              <View style={[styles.actionCircle, styles.deleteCircle]}>
                <Ionicons name="trash" size={22} color={Colors.white} />
              </View>
              <Text style={[styles.actionLabel, styles.deleteLabel]}>Delete</Text>
            </Pressable>
          )}
        </View>
      </View>

      <CompressSheet
        visible={showCompressSheet}
        totalOriginalSize={currentAsset?.fileSize || 0}
        itemCount={1}
        onClose={() => setShowCompressSheet(false)}
        onConfirm={handleCompressConfirm}
      />
    </View>
  );
}

const MediaPage = React.memo(function MediaPage({ item, index, width, height, topInset, bottomBarHeight }: { item: MediaAssetInfo; index: number; width: number; height: number; topInset: number; bottomBarHeight: number }) {
  const activeIndex = React.useContext(ActiveIndexContext);
  const isActive = activeIndex === index;
  const isVideo = item.mediaType === "video";
  const [imageFailed, setImageFailed] = React.useState(false);
  const videoHeight = Math.max(height - bottomBarHeight - topInset, 1);

  return (
    <View style={{ width, height }}>
      {!isActive ? null : isVideo ? (
        <View style={[styles.mediaContainer, { paddingTop: topInset, paddingBottom: bottomBarHeight }]}>
          <VideoPlayer asset={item} width={width} height={videoHeight} />
        </View>
      ) : (
        <View style={styles.mediaContainer}>
          {imageFailed ? (
            <Text style={styles.errorText}>This photo preview couldn’t load.</Text>
          ) : (
            <Image
              source={item.uri}
              style={styles.fullImage}
              contentFit="contain"
              cachePolicy="disk"
              allowDownscaling
              enforceEarlyResizing
              onError={() => setImageFailed(true)}
            />
          )}
        </View>
      )}
    </View>
  );
});

function VideoPlayer({ asset, width, height }: { asset: MediaAssetInfo; width: number; height: number }) {
  const [state, setState] = React.useState<GalleryVideoState | "preview">("preview");
  const [attempt, setAttempt] = React.useState(0);
  const startPlayback = () => {
    setAttempt((current) => current + 1);
    setState("loading");
  };

  return (
    <View style={{ width, height }}>
      {(state === "loading" || state === "ready") && (
        <ActiveVideoPlayer
          key={attempt}
          uri={asset.uri}
          ready={state === "ready"}
          onState={setState}
        />
      )}
      {state !== "ready" && (
        <>
          <View style={styles.videoPosterFallback} pointerEvents="none">
            <Ionicons name="videocam-outline" size={58} color={Colors.textMuted} />
          </View>
          <Image
            source={asset.uri}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            cachePolicy="disk"
            allowDownscaling
            enforceEarlyResizing
            autoplay={false}
            accessible={false}
          />
          <View style={[styles.videoOverlay, state !== "preview" && styles.videoOverlayDimmed]}>
            {state === "preview" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Play video"
                onPress={startPlayback}
                style={styles.videoPlayButton}
                testID="play-video"
              >
                <Ionicons name="play" size={30} color={Colors.white} />
              </Pressable>
            ) : state === "loading" ? (
              <>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.videoStatusText} accessibilityLiveRegion="polite">
                  {Platform.OS === "ios" ? "Opening video from Photos…" : "Opening video…"}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.videoStatusText} accessibilityLiveRegion="polite">
                  This video couldn’t be opened. If it’s stored in iCloud, check your connection and try again.
                </Text>
                <Pressable accessibilityRole="button" onPress={startPlayback} style={styles.retryButton} testID="retry-video">
                  <Text style={styles.retryLabel}>Try again</Text>
                </Pressable>
              </>
            )}
          </View>
        </>
      )}
    </View>
  );
}

function ActiveVideoPlayer({ uri, ready, onState }: {
  uri: string;
  ready: boolean;
  onState: (state: GalleryVideoState) => void;
}) {
  const player = useVideoPlayer(null);
  React.useEffect(() => openGalleryVideo(player, uri, onState), [player, uri, onState]);
  return (
    <VideoView
      player={player}
      style={[StyleSheet.absoluteFill, !ready && styles.loadingVideo]}
      contentFit="contain"
      nativeControls={ready}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000",
    zIndex: 100,
  },
  mediaContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  fullImage: {
    width: "100%",
    height: "100%",
  },
  videoPosterFallback: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.background,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingVideo: { opacity: 0 },
  videoOverlay: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 24,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  videoOverlayDimmed: { backgroundColor: "rgba(0,0,0,0.65)" },
  videoPlayButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.75)",
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 3,
  },
  videoStatusText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.white,
    textAlign: "center",
  },
  retryButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
  },
  retryLabel: { color: Colors.text, fontFamily: "Inter_600SemiBold" },
  errorText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.8)",
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  infoSection: {
    marginBottom: 14,
  },
  filename: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: Colors.white,
    marginBottom: 6,
  },
  infoRow: {
    flexDirection: "row",
    gap: 12,
    flexWrap: "wrap",
  },
  infoBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  infoText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textSecondary,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  actionButton: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  actionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteCircle: {
    backgroundColor: "rgba(255, 107, 107, 0.3)",
  },
  compressCircle: {
    backgroundColor: "rgba(0, 201, 167, 0.3)",
  },
  keepCircle: {
    backgroundColor: "rgba(0, 201, 167, 0.3)",
  },
  keeperCircle: {
    backgroundColor: Colors.primary,
  },
  keepLabel: {
    color: Colors.primary,
  },
  actionLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: Colors.textSecondary,
  },
  deleteLabel: {
    color: Colors.accent,
  },
  compressLabel: {
    color: Colors.primary,
  },
});
