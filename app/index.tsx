import React, { useState, useCallback, useRef, useMemo, useLayoutEffect } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  Text,
  Pressable,
  Alert,
  ActivityIndicator,
  AppState,
  RefreshControl,
  useWindowDimensions,
  Platform,
} from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import { GestureDetector } from "react-native-gesture-handler";
import { useGalleryDrag } from "@/hooks/useGalleryDrag";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import {
  MediaFilter,
  MediaAssetInfo,
  SortOption,
  CompressionPreset,
  fetchMediaPage,
  estimateFileSize,
  deleteAssets,
  compressPhoto,
  formatFileSize,
  sortAssets,
} from "@/lib/media";
import MediaThumbnail from "@/components/MediaThumbnail";
import SelectionBar from "@/components/SelectionBar";
import GalleryControlsDrawer, {
  COLLAPSED_DRAWER_HEIGHT,
  EXPANDED_DRAWER_HEIGHT,
} from "@/components/GalleryControlsDrawer";
import MediaViewer from "@/components/MediaViewer";
import PermissionScreen from "@/components/PermissionScreen";
import CompressSheet from "@/components/CompressSheet";
import FeedbackModal from "@/components/FeedbackModal";
import { useRecentlyDeletedNotice } from "@/components/RecentlyDeletedBanner";
import { trackEvent } from "@/lib/analytics";
import { nextGalleryPage, readGalleryCounts } from "@/lib/gallery-pagination";
import { appendGalleryPage, galleryRowLayout } from "@/lib/gallery-layout";
import { DiagnosticReport } from "@/components/DiagnosticReport";

const NUM_COLUMNS = 3;
const TILE_INSET = 1;
const GALLERY_PAGE_SIZE = 90;

const galleryKey = (asset: MediaAssetInfo) => asset.id;

function galleryRequest() {
  return { pending: false, cursor: undefined as string | undefined, seenCursors: new Set<string>(), seenIds: new Set<string>() };
}

function WebFallback() {
  const insets = useSafeAreaInsets();
  const topInset = insets.top + 67;

  return (
    <View style={[webFallbackStyles.container, { paddingTop: topInset }]}>
      <View style={webFallbackStyles.content}>
        <View style={webFallbackStyles.iconContainer}>
          <Ionicons name="phone-portrait-outline" size={48} color={Colors.primary} />
        </View>
        <Text style={webFallbackStyles.title}>Open on Your Device</Text>
        <Text style={webFallbackStyles.description}>
          This app requires access to your device’s photo library. Please open it on your iPhone or Android device using the Expo Go app.
        </Text>
      </View>
    </View>
  );
}

const webFallbackStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  content: {
    alignItems: "center",
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: "rgba(0, 201, 167, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 24,
    color: Colors.text,
    textAlign: "center",
    marginBottom: 12,
  },
  description: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
  },
});

export default function GalleryScreen() {
  if (Platform.OS === "web") {
    return <WebFallback />;
  }

  return <NativeGalleryScreen />;
}

function NativeGalleryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const topInset = insets.top;
  const { showRecentlyDeletedNotice } = useRecentlyDeletedNotice();

  const [permission, requestPermission] = MediaLibrary.usePermissions();
  const [assets, setAssets] = useState<MediaAssetInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [libraryCounts, setLibraryCounts] = useState<{ photo: number | null; video: number | null }>({ photo: null, video: null });
  const [countRevision, setCountRevision] = useState(0);
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const sortRef = useRef<SortOption>("newest");
  const oldestFirst = sortBy === "oldest";
  const reduceMotion = useReducedMotion();
  const [listHeaderHeight, setListHeaderHeight] = useState(0);
  const [selectMode, setSelectMode] = useState(false);
  const [selectionBarHeight, setSelectionBarHeight] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [canLoadMore, setCanLoadMore] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [memoryWarning, setMemoryWarning] = useState(false);
  const [loadIssue, setLoadIssue] = useState<"unavailable" | "stalled" | null>(null);
  const [viewingIndex, setViewingIndex] = useState<number | null>(null);
  const [showBulkCompressSheet, setShowBulkCompressSheet] = useState(false);
  const [compressingProgress, setCompressingProgress] = useState<{ current: number; total: number; bytesSaved: number } | null>(null);
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);

  const selectedPhotoCount = useMemo(
    () => assets.filter((a) => selectedIds.has(a.id) && a.mediaType === "photo").length,
    [assets, selectedIds]
  );
  const selectedPhotoSize = useMemo(
    () =>
      assets
        .filter((a) => selectedIds.has(a.id) && a.mediaType === "photo")
        .reduce((sum, a) => sum + a.fileSize, 0),
    [assets, selectedIds]
  );

  const requestRef = useRef(galleryRequest());

  const stride = width / NUM_COLUMNS;
  const itemSize = stride - TILE_INSET * 2;
  const bottomOverlay = selectionBarHeight || 120 + Math.max(insets.bottom, 12);

  const totalSize = useMemo(
    () => assets.reduce((sum, a) => sum + a.fileSize, 0),
    [assets]
  );
  const selectedSize = useMemo(
    () =>
      assets
        .filter((a) => selectedIds.has(a.id))
        .reduce((sum, a) => sum + a.fileSize, 0),
    [assets, selectedIds]
  );

  const addDragSelection = useCallback((ids: string[]) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const id of ids) next.add(id);
      return next.size > previous.size ? next : previous;
    });
  }, []);
  const drag = useGalleryDrag({ enabled: selectMode, items: assets, columns: NUM_COLUMNS,
    stride, inset: TILE_INSET, bottomOverlay, addSelection: addDragSelection });
  const filteredAssets = drag.items;
  const displayedAssets = useRef(filteredAssets);
  useLayoutEffect(() => { displayedAssets.current = filteredAssets; }, [filteredAssets]);
  const getItemLayout = useCallback(
    (_data: ArrayLike<MediaAssetInfo> | null | undefined, row: number) =>
      galleryRowLayout(row, stride, listHeaderHeight),
    [stride, listHeaderHeight],
  );


  const loadAssets = useCallback(async (first: boolean, targetFilter: MediaFilter) => {
    const request = requestRef.current;
    if (request.pending || (!first && !request.cursor)) return;
    const after = first ? undefined : request.cursor;
    request.pending = true;
    setLoading(true);
    setLoadIssue(null);

    try {
      const page = await fetchMediaPage(targetFilter, after, GALLERY_PAGE_SIZE, oldestFirst);
      if (requestRef.current !== request) return;
      if (first) {
        request.seenIds.clear();
        request.seenCursors.clear();
      }
      const next = nextGalleryPage(page, after, request.seenCursors, request.seenIds);
      const items = next.assets.map((asset): MediaAssetInfo => ({
        id: asset.id,
        uri: asset.uri,
        filename: asset.filename,
        mediaType: asset.mediaType,
        width: asset.width,
        height: asset.height,
        duration: asset.duration,
        creationTime: asset.creationTime,
        modificationTime: asset.modificationTime,
        fileSize: estimateFileSize(asset),
      }));
      request.cursor = next.cursor;
      setCanLoadMore(Boolean(next.cursor));
      setLoadIssue(next.stalled ? "stalled" : null);
      const pageSort = sortRef.current;
      setAssets((current) => appendGalleryPage(first ? [] : current, items, pageSort));
      setTotalCount(page.totalCount);
      setInitialLoaded(true);
      if (first) trackEvent("media_library_first_page_loaded", {
        item_count: items.length,
        photo_count: items.filter((a) => a.mediaType === "photo").length,
        video_count: items.filter((a) => a.mediaType === "video").length,
      });
    } catch {
      if (requestRef.current === request) setLoadIssue("unavailable");
    } finally {
      request.pending = false;
      if (requestRef.current === request) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [oldestFirst]);

  React.useEffect(() => {
    if (Platform.OS !== "ios") return;
    const subscription = AppState.addEventListener("memoryWarning", () => {
      setMemoryWarning(true);
    });
    return () => subscription.remove();
  }, []);

  const granted = Boolean(permission?.granted);
  const accessPrivileges = permission?.accessPrivileges;
  React.useEffect(() => {
    if (!granted) {
      setLibraryCounts({ photo: null, video: null });
      return;
    }
    let active = true;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const request = () => {
      const id = ++revision;
      void readGalleryCounts(fetchMediaPage).then((result) => {
        if (active && revision === id) setLibraryCounts(result);
      });
    };
    // Give the first gallery page priority over the two count-only queries.
    timer = setTimeout(request, 250);
    const listener = MediaLibrary.addListener(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(request, 350);
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      listener.remove();
    };
  }, [granted, accessPrivileges, countRevision]);
  React.useEffect(() => {
    requestRef.current = galleryRequest();
    setAssets([]);
    setTotalCount(0);
    setCanLoadMore(false);
    setInitialLoaded(false);
    setRefreshing(false);
    setLoadIssue(null);
    if (granted) void loadAssets(true, filter);
    else setLoading(false);
    return () => { requestRef.current = galleryRequest(); };
  }, [granted, filter, loadAssets]);

  const handleRefresh = useCallback(() => {
    if (requestRef.current.pending) return;
    requestRef.current = galleryRequest();
    setCanLoadMore(false);
    setRefreshing(true);
    setCountRevision((previous) => previous + 1);
    void loadAssets(true, filter);
  }, [filter, loadAssets]);

  const handlePermissionGranted = useCallback(async () => {
    try {
      const result = await requestPermission();
      trackEvent("media_permission_result", {
        granted: Boolean(result?.granted),
        can_ask_again: Boolean(result?.canAskAgain),
      });
    } catch {
      Alert.alert("Couldn’t open photo access", "Please check Photo Library access in Settings and try again.");
    }
  }, [requestPermission]);

  const handleThumbnailPress = useCallback(
    (asset: MediaAssetInfo) => {
      if (selectMode) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(asset.id)) {
            next.delete(asset.id);
          } else {
            next.add(asset.id);
          }
          if (next.size === 0) {
            setSelectMode(false);
          }
          return next;
        });
      } else {
        const idx = displayedAssets.current.findIndex((a) => a.id === asset.id);
        trackEvent("media_viewer_opened", { media_type: asset.mediaType });
        setViewingIndex(idx >= 0 ? idx : 0);
      }
    },
    [selectMode]
  );

  const handleLongPress = useCallback((asset: MediaAssetInfo) => {
    trackEvent("selection_started", { source: "long_press", media_type: asset.mediaType });
    setSelectMode(true);
    setSelectedIds(new Set([asset.id]));
  }, []);

  const handleSelectAll = useCallback(() => {
    const allIds = filteredAssets.map((a) => a.id);
    const allSelected = allIds.every((id) => selectedIds.has(id));

    if (allSelected) {
      setSelectedIds(new Set());
      setSelectMode(false);
    } else {
      setSelectedIds(new Set(allIds));
    }
    trackEvent("selection_all_toggled", {
      selected: !allSelected,
      item_count: allIds.length,
    });
  }, [filteredAssets, selectedIds]);

  const handleCancelSelection = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const handleDelete = useCallback(() => {
    if (selectedIds.size === 0) return;

    const count = selectedIds.size;
    const sizeStr = formatFileSize(selectedSize);

    Alert.alert(
      "Delete Media",
      `Are you sure you want to delete ${count} item${count > 1 ? "s" : ""}? This will free up ${sizeStr} of storage.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            const ids = Array.from(selectedIds);
            const success = await deleteAssets(ids);

            if (success) {
              trackEvent("media_delete_completed", {
                item_count: ids.length,
                outcome: "success",
              });
              setAssets((prev) =>
                prev.filter((a) => !selectedIds.has(a.id))
              );
              setTotalCount((prev) => prev - ids.length);
              if (Platform.OS !== "web") {
                Haptics.notificationAsync(
                  Haptics.NotificationFeedbackType.Success
                );
              }
              showRecentlyDeletedNotice(ids.length);
            } else {
              trackEvent("media_delete_completed", {
                item_count: ids.length,
                outcome: "failure",
              });
              Alert.alert(
                "Error",
                "Some items could not be deleted. They may have already been removed."
              );
            }

            setSelectedIds(new Set());
            setSelectMode(false);
            setDeleting(false);
          },
        },
      ]
    );
  }, [selectedIds, selectedSize, showRecentlyDeletedNotice]);

  const handleFilterChange = useCallback(
    (newFilter: MediaFilter) => {
      trackEvent("filter_changed", { filter: newFilter });
      setFilter(newFilter);
      if (selectMode) {
        setSelectMode(false);
        setSelectedIds(new Set());
      }
    },
    [selectMode]
  );

  const handleSortChange = useCallback((newSort: SortOption) => {
    trackEvent("sort_changed", { sort: newSort });
    const directionChanged = (newSort === "oldest") !== (sortRef.current === "oldest");
    sortRef.current = newSort;
    setSortBy(newSort);
    drag.list.current?.scrollToOffset({ offset: 0, animated: false });
    if (!directionChanged) setAssets((current) => sortAssets(current, newSort));
  }, [drag.list]);

  const replaceAssetInList = useCallback(
    (oldId: string, newAsset: MediaAssetInfo) => {
      setAssets((prev) => {
        const idx = prev.findIndex((a) => a.id === oldId);
        if (idx === -1) return [newAsset, ...prev.filter((a) => a.id !== oldId)];
        const next = [...prev];
        next[idx] = newAsset;
        return next;
      });
    },
    []
  );

  const handleSinglePhotoCompress = useCallback(
    async (asset: MediaAssetInfo, preset: CompressionPreset) => {
      if (asset.mediaType !== "photo") return;
      setCompressingProgress({ current: 0, total: 1, bytesSaved: 0 });
      try {
        const result = await compressPhoto(asset, preset);
        const newAsset: MediaAssetInfo = {
          id: result.newAssetId,
          uri: result.newUri,
          filename: asset.filename,
          mediaType: "photo",
          width: asset.width,
          height: asset.height,
          duration: 0,
          creationTime: asset.creationTime,
          modificationTime: Date.now(),
          fileSize: result.newFileSize,
        };
        replaceAssetInList(asset.id, newAsset);
        setCompressingProgress(null);
        if (Platform.OS !== "web") {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        Alert.alert(
          "Photo compressed",
          `Saved ${formatFileSize(result.bytesSaved)} (${formatFileSize(result.originalFileSize)} → ${formatFileSize(result.newFileSize)})`
        );
        trackEvent("photo_compression_completed", {
          mode: "single",
          preset: preset.key,
          success_count: 1,
          bytes_saved: result.bytesSaved,
        });
      } catch (err) {
        setCompressingProgress(null);
        console.error("Compression failed:", err);
        trackEvent("photo_compression_completed", {
          mode: "single",
          preset: preset.key,
          success_count: 0,
          bytes_saved: 0,
        });
        Alert.alert("Compression failed", "Could not compress this photo. It may be in an unsupported format.");
      }
    },
    [replaceAssetInList]
  );

  const handleBulkCompressPress = useCallback(() => {
    if (selectedPhotoCount === 0) return;
    const hasNonPhotos = Array.from(selectedIds).some((id) => {
      const a = assets.find((x) => x.id === id);
      return a && a.mediaType !== "photo";
    });
    if (hasNonPhotos) {
      Alert.alert(
        "Videos can't be compressed",
        "Video compression isn't available in this version. Only the selected photos will be compressed.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Continue", onPress: () => setShowBulkCompressSheet(true) },
        ]
      );
    } else {
      setShowBulkCompressSheet(true);
    }
  }, [selectedPhotoCount, selectedIds, assets]);

  const handleBulkCompressConfirm = useCallback(
    async (preset: CompressionPreset) => {
      setShowBulkCompressSheet(false);
      const photosToCompress = assets.filter(
        (a) => selectedIds.has(a.id) && a.mediaType === "photo"
      );
      if (photosToCompress.length === 0) return;

      setSelectMode(false);
      setSelectedIds(new Set());

      let totalSaved = 0;
      let successCount = 0;
      let failCount = 0;
      setCompressingProgress({ current: 0, total: photosToCompress.length, bytesSaved: 0 });

      for (let i = 0; i < photosToCompress.length; i++) {
        const photo = photosToCompress[i];
        try {
          const result = await compressPhoto(photo, preset);
          const newAsset: MediaAssetInfo = {
            id: result.newAssetId,
            uri: result.newUri,
            filename: photo.filename,
            mediaType: "photo",
            width: photo.width,
            height: photo.height,
            duration: 0,
            creationTime: photo.creationTime,
            modificationTime: Date.now(),
            fileSize: result.newFileSize,
          };
          replaceAssetInList(photo.id, newAsset);
          totalSaved += result.bytesSaved;
          successCount++;
        } catch (err) {
          console.error("Compression failed for", photo.filename, err);
          failCount++;
        }
        setCompressingProgress({
          current: i + 1,
          total: photosToCompress.length,
          bytesSaved: totalSaved,
        });
      }

      setCompressingProgress(null);
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(
          successCount === 0
            ? Haptics.NotificationFeedbackType.Error
            : Haptics.NotificationFeedbackType.Success
        );
      }
      if (successCount === 0) {
        Alert.alert(
          "Compression failed",
          `Could not compress any of the ${failCount} photo${failCount !== 1 ? "s" : ""}.`
        );
      } else {
        Alert.alert(
          "Compression complete",
          `Compressed ${successCount} photo${successCount !== 1 ? "s" : ""}${failCount > 0 ? ` (${failCount} failed)` : ""}. Saved ${formatFileSize(totalSaved)} of storage.`
        );
      }
      trackEvent("photo_compression_completed", {
        mode: "bulk",
        preset: preset.key,
        item_count: photosToCompress.length,
        success_count: successCount,
        failed_count: failCount,
        bytes_saved: totalSaved,
      });
    },
    [assets, selectedIds, replaceAssetInList]
  );

  const renderItem = useCallback(({ item }: { item: MediaAssetInfo }) => (
    <MediaThumbnail
      asset={item}
      isSelected={selectedIds.has(item.id)}
      selectMode={selectMode}
      onPress={handleThumbnailPress}
      onLongPress={handleLongPress}
      size={itemSize}
      reduceMotion={reduceMotion}
    />
  ), [selectedIds, selectMode, handleThumbnailPress, handleLongPress, itemSize, reduceMotion]);

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <PermissionScreen
        onRequestPermission={handlePermissionGranted}
        isDenied={permission.status === "denied"}
        canAskAgain={permission.canAskAgain}
      />
    );
  }

  const allSelected =
    filteredAssets.length > 0 &&
    filteredAssets.every((a) => selectedIds.has(a.id));

  const listHeader = (
    <View onLayout={({ nativeEvent }) => {
      const height = nativeEvent.layout.height;
      drag.headerHeight.current = height;
      setListHeaderHeight(height);
    }}>
      {selectMode && (
        <View style={styles.selectModeHeader}>
          <Ionicons name="checkmark-circle" size={16} color={Colors.primary} />
          <Text style={styles.selectModeText}>
            Tap to select, or hold and drag across items
          </Text>
        </View>
      )}
    </View>
  );

  const ListEmpty = () => {
    if (loadIssue && !assets.length) return null;
    if (loading || !initialLoaded) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.emptyText}>Loading your media...</Text>
        </View>
      );
    }
    return (
      <View style={styles.emptyContainer}>
        <Ionicons
          name={filter === "video" ? "videocam-off" : "image-outline"}
          size={48}
          color={Colors.textMuted}
        />
        <Text style={styles.emptyTitle}>
          {filter === "all"
            ? "No Media Found"
            : filter === "photo"
              ? "No Photos Found"
              : "No Videos Found"}
        </Text>
        <Text style={styles.emptyText}>
          Your {filter === "all" ? "media" : filter} library is empty
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: topInset + 8 }]}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {assets.length
              ? `${assets.length.toLocaleString()} loaded ${assets.length === 1 ? "file" : "files"}. ${formatFileSize(totalSize)}`
              : "Your Media"}
          </Text>
        </View>
        {!selectMode ? (
          <Pressable
            onPress={() => {
              if (Platform.OS !== "web") Haptics.selectionAsync();
              setSelectMode(true);
            }}
            style={styles.headerButton}
            testID="enter-select-mode"
          >
            <Ionicons name="checkmark-circle-outline" size={22} color={Colors.primary} />
          </Pressable>
        ) : (
          <Text style={styles.selectedCountHeader}>
            {selectedIds.size} selected
          </Text>
        )}
      </View>

      {memoryWarning && (
        <View style={styles.memoryWarning}>
          <Text accessibilityLiveRegion="polite" style={styles.memoryWarningText}>
            iOS reported low memory. Automatic loading is paused.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => {
            setMemoryWarning(false);
          }} style={styles.pageAction}>
            <Text style={styles.pageActionText}>Resume automatic loading</Text>
          </Pressable>
        </View>
      )}

      <GestureDetector gesture={drag.selectDrag}>
      <View collapsable={false} style={styles.galleryViewport} onLayout={({ nativeEvent }) => {
        drag.viewport.current = nativeEvent.layout.height;
      }}>
      <GestureDetector gesture={drag.nativeScroll}>
      <FlatList
        ref={drag.list}
        key={`${filter}-${oldestFirst}`}
        onScroll={({ nativeEvent }) => { drag.scrollY.current = nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        onContentSizeChange={(_, height) => { drag.contentHeight.current = height; }}
        contentInsetAdjustmentBehavior="never"
        data={filteredAssets}
        getItemLayout={getItemLayout}
        renderItem={renderItem}
        keyExtractor={galleryKey}
        numColumns={NUM_COLUMNS}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={ListEmpty}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingBottom:
              selectMode
                ? bottomOverlay + 12
                : (controlsExpanded ? EXPANDED_DRAWER_HEIGHT : COLLAPSED_DRAWER_HEIGHT) + Math.max(insets.bottom, 12),
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        ListFooterComponent={
          canLoadMore || loading || loadIssue || (initialLoaded && assets.length > 0) ? (
            <View style={styles.loadingMore}>
              <View style={styles.loadingMoreInfo}>
                {initialLoaded && assets.length > 0 && (
                  <Text style={styles.loadingMoreText}>
                    {assets.length}{totalCount > 0 ? ` of ${totalCount}` : ""} items loaded. {sortBy === "largest" || sortBy === "smallest"
                      ? "New batches are sorted by size without moving earlier items."
                      : "Selection applies to loaded items."}
                  </Text>
                )}
                {loadIssue && (
                  <Text style={styles.loadingMoreText}>
                    {loadIssue === "stalled"
                      ? "The photo library stopped returning new items. Pull to refresh to try again."
                      : "Some media couldn’t load. Check photo access and try again."}
                  </Text>
                )}
                {loadIssue && (
                  <Pressable accessibilityRole="button" onPress={() => setShowDiagnostics(true)} style={styles.pageAction}>
                    <Text style={styles.pageActionText}>View diagnostic report</Text>
                  </Pressable>
                )}
                {assets.length > 0 && (
                  <View style={styles.pageProgress}>
                    {loading && <ActivityIndicator size="small" color={Colors.primary} accessibilityLabel="Loading more media" />}
                  </View>
                )}
                {!loading && canLoadMore && loadIssue && (
                  <Pressable accessibilityRole="button" onPress={() => { void loadAssets(false, filter); }} style={styles.pageAction}>
                    <Text style={styles.pageActionText}>Retry loading more</Text>
                  </Pressable>
                )}
                {!loading && loadIssue && !canLoadMore && (
                  <Pressable accessibilityRole="button" onPress={handleRefresh} style={styles.pageAction}>
                    <Text style={styles.pageActionText}>Retry gallery</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ) : undefined
        }
        onEndReached={() => {
          if (canLoadMore && !memoryWarning && !loadIssue && !requestRef.current.pending) {
            void loadAssets(false, filter);
          }
        }}
        onEndReachedThreshold={0.7}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === "android"}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={32}
        windowSize={3}
      />
      </GestureDetector>
      </View>
      </GestureDetector>

      <DiagnosticReport visible={showDiagnostics} onClose={() => setShowDiagnostics(false)} event="gallery_load_failed" />

      {!selectMode && (
        <GalleryControlsDrawer
          expanded={controlsExpanded}
          bottomInset={insets.bottom}
          totalItems={filter === "all" && initialLoaded
            ? totalCount
            : libraryCounts.photo !== null && libraryCounts.video !== null
              ? libraryCounts.photo + libraryCounts.video
              : null}
          totalSize={totalSize}
          photoCount={filter === "photo" && initialLoaded ? totalCount : libraryCounts.photo}
          videoCount={filter === "video" && initialLoaded ? totalCount : libraryCounts.video}
          loadedItems={assets.length}
          activeFilter={filter}
          activeSort={sortBy}
          onToggle={() => setControlsExpanded((current) => !current)}
            onOpenFeedback={() => {
              trackEvent("feedback_opened");
              setShowFeedbackModal(true);
            }}
          onFilterChange={handleFilterChange}
          onSortChange={handleSortChange}
        />
      )}

      {selectMode && (
        <SelectionBar
          onLayout={({ nativeEvent }) => setSelectionBarHeight(nativeEvent.layout.height)}
          selectedCount={selectedIds.size}
          totalSize={selectedSize}
          selectedPhotoCount={selectedPhotoCount}
          onDelete={handleDelete}
          onCompress={handleBulkCompressPress}
          onSelectAll={handleSelectAll}
          onCancel={handleCancelSelection}
          allSelected={allSelected}
        />
      )}

      {deleting && (
        <View style={styles.deletingOverlay}>
          <View style={styles.deletingBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.deletingText}>Deleting...</Text>
          </View>
        </View>
      )}

      <CompressSheet
        visible={showBulkCompressSheet}
        totalOriginalSize={selectedPhotoSize}
        itemCount={selectedPhotoCount}
        onClose={() => setShowBulkCompressSheet(false)}
        onConfirm={handleBulkCompressConfirm}
      />

      {compressingProgress && (
        <View style={styles.deletingOverlay}>
          <View style={styles.deletingBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.deletingText}>
              {compressingProgress.total > 1
                ? `Compressing ${compressingProgress.current} of ${compressingProgress.total}...`
                : "Compressing photo..."}
            </Text>
            {compressingProgress.bytesSaved > 0 && (
              <Text style={styles.loadingBoxText}>
                Saved so far: {formatFileSize(compressingProgress.bytesSaved)}
              </Text>
            )}
          </View>
        </View>
      )}

      {viewingIndex !== null && (
        <MediaViewer
          assets={filteredAssets}
          initialIndex={viewingIndex}
          onClose={() => setViewingIndex(null)}
          onCompress={async (asset, preset) => {
            setViewingIndex(null);
            await handleSinglePhotoCompress(asset, preset);
          }}
          onDelete={async (asset) => {
            try {
              const success = await deleteAssets([asset.id]);
              if (success) {
                setAssets((prev) => prev.filter((a) => a.id !== asset.id));
                setTotalCount((prev) => prev - 1);
                setViewingIndex(null);
                if (Platform.OS !== "web") {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
                showRecentlyDeletedNotice(1);
              } else {
                Alert.alert("Error", "Could not delete this file. It may have already been removed.");
              }
            } catch {
              Alert.alert("Error", "Something went wrong while deleting.");
            }
          }}
        />
      )}

      <FeedbackModal
        visible={showFeedbackModal}
        onClose={() => setShowFeedbackModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 8,
    backgroundColor: Colors.background,
  },
  headerLeft: {
    flex: 1,
    marginRight: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerTitle: {
    flexShrink: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    color: Colors.text,
  },
  headerButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedCountHeader: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: Colors.primary,
  },
  galleryViewport: { flex: 1 },
  listContent: {
    flexGrow: 1,
  },
  selectModeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    gap: 6,
    marginHorizontal: 16,
    marginBottom: 4,
    backgroundColor: "rgba(0, 201, 167, 0.1)",
    borderRadius: 8,
  },
  selectModeText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.primary,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 18,
    color: Colors.text,
    marginTop: 8,
  },
  emptyText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(11, 20, 38, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 50,
  },
  loadingBox: {
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 32,
    alignItems: "center",
    gap: 12,
    marginHorizontal: 40,
  },
  loadingBoxTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: Colors.text,
  },
  loadingBoxText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
  },
  deletingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 100,
  },
  deletingBox: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    gap: 16,
  },
  deletingText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    color: Colors.text,
  },
  memoryWarning: { backgroundColor: Colors.surface, padding: 12 },
  memoryWarningText: { color: Colors.white, textAlign: "center" },
  pageAction: { alignSelf: "center", padding: 12 },
  pageActionText: { color: Colors.primary, fontFamily: "Inter_600SemiBold" },
  loadingMore: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    paddingHorizontal: 24,
    gap: 12,
  },
  loadingMoreInfo: {
    flex: 1,
    gap: 6,
  },
  pageProgress: { height: 20 },
  loadingMoreText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.textSecondary,
  },
  progressBarBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.surfaceHighlight,
    overflow: "hidden" as const,
  },
  progressBarFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
});
