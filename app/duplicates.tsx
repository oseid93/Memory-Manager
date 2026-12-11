import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  View,
  StyleSheet,
  Text,
  Pressable,
  FlatList,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import Colors from "@/constants/colors";
import {
  MediaAssetInfo,
  DuplicateGroup,
  fetchMediaPage,
  estimateFileSize,
  findDuplicateGroupsStreaming,
  deleteAssets,
  formatFileSize,
} from "@/lib/media";
import {
  computeHashesForAssets,
  pruneHashCache,
  ImageHash,
} from "@/lib/imageHash";
import DuplicateGroupCard from "@/components/DuplicateGroupCard";
import MediaViewer from "@/components/MediaViewer";
import { useRecentlyDeletedNotice } from "@/components/RecentlyDeletedBanner";
import { trackEvent } from "@/lib/analytics";

// Native pre-processing can decode a full image before shrinking it for hashing.
const MAX_SCAN_PHOTOS = 500;
const MAX_SCAN_PAGES = 10;
const SCAN_PAGE_SIZE = 100;
const MAX_FINGERPRINT_PIXELS = 20_000_000;

export default function DuplicatesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showRecentlyDeletedNotice } = useRecentlyDeletedNotice();
  const [permission] = MediaLibrary.usePermissions();
  const accessPrivileges = (permission as any)?.accessPrivileges;

  const [scanning, setScanning] = useState(false);
  const [scanPhase, setScanPhase] = useState<"idle" | "listing" | "fingerprinting" | "matching">("idle");
  const [hashProgress, setHashProgress] = useState<{ processed: number; total: number }>({
    processed: 0,
    total: 0,
  });
  const [scanned, setScanned] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const [scanTotal, setScanTotal] = useState(0);
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [scanIssue, setScanIssue] = useState<string | null>(null);
  const [keepOverrides, setKeepOverrides] = useState<Record<string, string>>({});
  const [selectedToDelete, setSelectedToDelete] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [viewer, setViewer] = useState<{ groupId: string; index: number } | null>(null);

  const scanRunId = useRef(0);
  const activeScan = useRef<{ aborted: boolean } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const scanLibrary = useCallback(async () => {
    if (activeScan.current) return;
    const signal = { aborted: false };
    activeScan.current = signal;
    const runId = ++scanRunId.current;
    const isCurrent = () => scanRunId.current === runId;
    const isStale = () => signal.aborted || !isCurrent();
    const issues: string[] = [];

    setScanning(true);
    setCancelling(false);
    setScanned(false);
    setScanCount(0);
    setScanTotal(0);
    setGroups([]);
    setScanIssue(null);
    setKeepOverrides({});
    setSelectedToDelete(new Set());
    setViewer(null);
    setScanPhase("listing");
    setHashProgress({ processed: 0, total: 0 });
    try {
      let cursor: string | undefined;
      let hasMore = true;
      const seenCursors = new Set<string>();
      const seenAssets = new Set<string>();
      let total = 0;
      let pages = 0;
      let paginationInterrupted = false;
      const all: MediaAssetInfo[] = [];

      while (hasMore && all.length < MAX_SCAN_PHOTOS && pages < MAX_SCAN_PAGES) {
        if (isStale()) return;
        if (cursor && seenCursors.has(cursor)) {
          paginationInterrupted = true;
          break;
        }
        if (cursor) seenCursors.add(cursor);

        const page = await fetchMediaPage(
          "photo",
          cursor,
          Math.min(SCAN_PAGE_SIZE, MAX_SCAN_PHOTOS - all.length),
        );
        if (isStale()) return;
        pages++;
        for (const a of page.assets) {
          if (all.length >= MAX_SCAN_PHOTOS) {
            paginationInterrupted = true;
            break;
          }
          if (seenAssets.has(a.id)) continue;
          seenAssets.add(a.id);
          all.push({
            id: a.id,
            uri: a.uri,
            filename: a.filename,
            mediaType: a.mediaType,
            width: a.width,
            height: a.height,
            duration: a.duration,
            creationTime: a.creationTime,
            modificationTime: a.modificationTime,
            fileSize: estimateFileSize(a),
          });
        }
        const nextCursor = page.endCursor || undefined;
        const cursorAdvanced = nextCursor !== undefined && nextCursor !== cursor;
        cursor = nextCursor;
        hasMore = page.hasNextPage && page.assets.length > 0 && cursorAdvanced;
        paginationInterrupted ||= page.hasNextPage && !hasMore;
        if (page.totalCount > 0) total = page.totalCount;
        setScanTotal(total);
        setScanCount(all.length);
        if (hasMore) await new Promise<void>((r) => setTimeout(r, 0));
      }
      if (isStale()) return;

      const incomplete = hasMore || paginationInterrupted || (total > 0 && all.length < total);
      if (incomplete) {
        issues.push(
          `This scan checked ${all.length}${total > 0 ? ` of ${total}` : ""} recently modified photos. The rest of the library was not checked.`,
        );
      }
      if (accessPrivileges === "limited") {
        issues.push("Only photos allowed by limited access can be scanned.");
      }
      if (all.length === 0) issues.push("No photos were available to scan.");

      setScanPhase("fingerprinting");
      const eligible = all.filter(
        (a) => a.width > 0 && a.height > 0 && a.width * a.height <= MAX_FINGERPRINT_PIXELS,
      );
      setHashProgress({ processed: 0, total: eligible.length });
      let hashes: Map<string, ImageHash> = new Map();
      try {
        if (eligible.length > 0) {
          hashes = await computeHashesForAssets(
            eligible,
            ({ processed, total }) => {
              if (!isStale()) setHashProgress({ processed, total });
            },
            signal,
          );
        }
      } catch {
        // A failed content check is reported below without logging asset details.
      }
      if (isStale()) return;
      if (hashes.size < all.length) {
        issues.push(
          `Only ${hashes.size} of ${all.length} listed photos could be checked by image content. Very large, cloud-only or restricted photos may be missing from these results.`,
        );
      }
      // A bounded, interrupted or permission-limited scan isn't authoritative
      // for removing out-of-scope entries from the cache.
      if (!incomplete && accessPrivileges === "all" && all.length > 0) {
        pruneHashCache(seenAssets).catch(() => {});
      }

      setScanPhase("matching");
      setScanIssue(issues.length > 0 ? issues.join(" ") : null);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (isStale()) return;

      const selection = new Set<string>();
      const finalGroups = await findDuplicateGroupsStreaming(
        all,
        () => {},
        isStale,
        hashes,
      );
      if (isStale()) return;

      for (const g of finalGroups) {
        for (const a of g.assets) {
          if (a.id !== g.recommendedKeepId) selection.add(a.id);
        }
      }
      setGroups(finalGroups);
      setSelectedToDelete(selection);
      trackEvent("duplicate_scan_completed", {
        scanned_count: all.length,
        group_count: finalGroups.length,
        duplicate_item_count: finalGroups.reduce((count, group) => count + group.assets.length, 0),
      });
    } catch {
      if (!isStale()) setScanIssue("The photo scan could not finish. Try scanning again.");
    } finally {
      if (activeScan.current === signal) activeScan.current = null;
      if (isCurrent()) {
        if (signal.aborted) setScanIssue("The photo scan was stopped before it finished.");
        setScanning(false);
        setCancelling(false);
        setScanned(true);
        setScanPhase("idle");
      }
    }
  }, [accessPrivileges]);

  useEffect(() => {
    if (permission?.granted) {
      scanLibrary();
    }
    return () => {
      // Invalidate the current run rather than capturing an earlier generation.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      scanRunId.current++;
      if (activeScan.current) activeScan.current.aborted = true;
      activeScan.current = null;
    };
  }, [permission?.granted, scanLibrary]);

  const effectiveGroups = useMemo(
    () =>
      groups.map((g) => {
        const override = keepOverrides[g.id];
        const overrideValid = !!override && g.assets.some((a) => a.id === override);
        const baseValid = g.assets.some((a) => a.id === g.recommendedKeepId);
        let keepId: string;
        if (overrideValid) {
          keepId = override!;
        } else if (baseValid) {
          keepId = g.recommendedKeepId;
        } else {
          const fallback = g.assets.reduce(
            (best, cur) => (cur.fileSize > best.fileSize ? cur : best),
            g.assets[0]
          );
          keepId = fallback.id;
        }
        const totalSize = g.assets.reduce((s, a) => s + a.fileSize, 0);
        const keepSize = g.assets.find((a) => a.id === keepId)?.fileSize ?? 0;
        return {
          ...g,
          recommendedKeepId: keepId,
          potentialSavings: Math.max(0, totalSize - keepSize),
        };
      }),
    [groups, keepOverrides]
  );

  const totalDuplicateCount = useMemo(
    () => effectiveGroups.reduce((s, g) => s + g.assets.length, 0),
    [effectiveGroups]
  );

  const totalPotentialSavings = useMemo(() => {
    return effectiveGroups.reduce((s, g) => {
      const keepSize = g.assets.find((a) => a.id === g.recommendedKeepId)?.fileSize ?? 0;
      const total = g.assets.reduce((acc, a) => acc + a.fileSize, 0);
      return s + Math.max(0, total - keepSize);
    }, 0);
  }, [effectiveGroups]);

  const selectedSize = useMemo(() => {
    let sum = 0;
    for (const g of effectiveGroups) {
      for (const a of g.assets) {
        if (selectedToDelete.has(a.id)) sum += a.fileSize;
      }
    }
    return sum;
  }, [effectiveGroups, selectedToDelete]);

  const handleToggleAsset = useCallback((assetId: string) => {
    setSelectedToDelete((prev) => {
      const next = new Set(prev);
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  }, []);

  const handleSetKeep = useCallback((groupId: string, assetId: string) => {
    trackEvent("duplicate_keep_changed");
    setKeepOverrides((prev) => ({ ...prev, [groupId]: assetId }));
    setSelectedToDelete((prev) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) return prev;
      const next = new Set(prev);
      for (const a of group.assets) {
        if (a.id === assetId) next.delete(a.id);
        else next.add(a.id);
      }
      return next;
    });
  }, [groups]);

  const handleOpenViewer = useCallback((group: DuplicateGroup, index: number) => {
    trackEvent("duplicate_viewer_opened", { group_size: group.assets.length });
    setViewer({ groupId: group.id, index });
  }, []);

  const viewerGroup = useMemo(
    () => (viewer ? effectiveGroups.find((g) => g.id === viewer.groupId) ?? null : null),
    [viewer, effectiveGroups]
  );

  const handleDeleteFromViewer = useCallback(
    async (asset: MediaAssetInfo) => {
      if (!viewer) return;

      const group = groups.find((g) => g.id === viewer.groupId);
      if (!group || !group.assets.some((a) => a.id === asset.id)) return;

      setDeleting(true);
      const ok = await deleteAssets([asset.id]);
      if (ok) {
        trackEvent("duplicate_delete_completed", { mode: "viewer", item_count: 1, outcome: "success" });
        const remaining = group.assets.filter((a) => a.id !== asset.id);
        const groupSurvives = remaining.length >= 2;

        setGroups((prev) =>
          prev
            .map((g) => {
              if (g.id !== group.id) return g;
              if (!groupSurvives) return null;
              const recommendedKeepId = remaining.some((a) => a.id === g.recommendedKeepId)
                ? g.recommendedKeepId
                : remaining.reduce(
                    (best, cur) => (cur.fileSize > best.fileSize ? cur : best),
                    remaining[0]
                  ).id;
              return { ...g, assets: remaining, recommendedKeepId };
            })
            .filter((g): g is DuplicateGroup => g !== null)
        );
        setKeepOverrides((prev) => {
          if (!(group.id in prev)) return prev;
          if (groupSurvives && prev[group.id] !== asset.id) return prev;
          const next = { ...prev };
          delete next[group.id];
          return next;
        });
        setSelectedToDelete((prev) => {
          const next = new Set(prev);
          next.delete(asset.id);
          if (!groupSurvives) {
            for (const remainingAsset of remaining) next.delete(remainingAsset.id);
          }
          return next;
        });
        setViewer(
          groupSurvives
            ? { groupId: group.id, index: Math.min(viewer.index, remaining.length - 1) }
            : null
        );
        if (Platform.OS !== "web") {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        showRecentlyDeletedNotice(1);
      } else {
        trackEvent("duplicate_delete_completed", { mode: "viewer", item_count: 1, outcome: "failure" });
        Alert.alert("Error", "The photo could not be deleted.");
      }
      setDeleting(false);
    },
    [groups, viewer, showRecentlyDeletedNotice]
  );

  const handleDeleteOthersInGroup = useCallback(
    (group: DuplicateGroup) => {
      const keepId = group.recommendedKeepId;
      const keepInGroup = group.assets.some((a) => a.id === keepId);
      if (!keepInGroup || group.assets.length < 2) return;
      const idsToDelete = group.assets.filter((a) => a.id !== keepId).map((a) => a.id);
      if (idsToDelete.length === 0) return;
      const sizeToFree = group.assets
        .filter((a) => a.id !== keepId)
        .reduce((s, a) => s + a.fileSize, 0);

      Alert.alert(
        "Delete duplicates",
        `Delete ${idsToDelete.length} duplicate${idsToDelete.length > 1 ? "s" : ""} and free up ${formatFileSize(sizeToFree)}?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              setDeleting(true);
              const ok = await deleteAssets(idsToDelete);
              if (ok) {
                trackEvent("duplicate_delete_completed", {
                  mode: "group_duplicates",
                  item_count: idsToDelete.length,
                  outcome: "success",
                });
                setGroups((prev) => prev.filter((g) => g.id !== group.id));
                setKeepOverrides((prev) => {
                  if (!(group.id in prev)) return prev;
                  const next = { ...prev };
                  delete next[group.id];
                  return next;
                });
                setSelectedToDelete((prev) => {
                  const next = new Set(prev);
                  for (const a of group.assets) next.delete(a.id);
                  return next;
                });
                if (Platform.OS !== "web") {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
                showRecentlyDeletedNotice(idsToDelete.length);
              } else {
                trackEvent("duplicate_delete_completed", {
                  mode: "group_duplicates",
                  item_count: idsToDelete.length,
                  outcome: "failure",
                });
                Alert.alert("Error", "Some items could not be deleted.");
              }
              setDeleting(false);
            },
          },
        ]
      );
    },
    [showRecentlyDeletedNotice]
  );

  const handleDeleteAllInGroup = useCallback(
    (group: DuplicateGroup) => {
      const idsToDelete = group.assets.map((a) => a.id);
      if (idsToDelete.length === 0) return;
      const sizeToFree = group.assets.reduce((s, a) => s + a.fileSize, 0);

      Alert.alert(
        "Delete all photos",
        `Delete all ${idsToDelete.length} photo${idsToDelete.length > 1 ? "s" : ""} in this group and free up ${formatFileSize(sizeToFree)}? Nothing in this group will be kept.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete all",
            style: "destructive",
            onPress: async () => {
              setDeleting(true);
              const ok = await deleteAssets(idsToDelete);
              if (ok) {
                trackEvent("duplicate_delete_completed", {
                  mode: "group_all",
                  item_count: idsToDelete.length,
                  outcome: "success",
                });
                setGroups((prev) => prev.filter((g) => g.id !== group.id));
                setKeepOverrides((prev) => {
                  if (!(group.id in prev)) return prev;
                  const next = { ...prev };
                  delete next[group.id];
                  return next;
                });
                setSelectedToDelete((prev) => {
                  const next = new Set(prev);
                  for (const id of idsToDelete) next.delete(id);
                  return next;
                });
                if (Platform.OS !== "web") {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
                showRecentlyDeletedNotice(idsToDelete.length);
              } else {
                trackEvent("duplicate_delete_completed", {
                  mode: "group_all",
                  item_count: idsToDelete.length,
                  outcome: "failure",
                });
                Alert.alert("Error", "Some items could not be deleted.");
              }
              setDeleting(false);
            },
          },
        ]
      );
    },
    [showRecentlyDeletedNotice]
  );

  const handleDeleteAllSelected = useCallback(() => {
    if (selectedToDelete.size === 0) return;
    const ids = Array.from(selectedToDelete);
    Alert.alert(
      "Delete duplicates",
      `Delete ${ids.length} photo${ids.length > 1 ? "s" : ""} and free up ${formatFileSize(selectedSize)}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            const ok = await deleteAssets(ids);
            if (ok) {
              trackEvent("duplicate_delete_completed", {
                mode: "selected",
                item_count: ids.length,
                outcome: "success",
              });
              const idSet = new Set(ids);
              const nextGroups = groups
                .map((g) => {
                  const remaining = g.assets.filter((a) => !idSet.has(a.id));
                  if (remaining.length < 2) return null;
                  const recommended = remaining.some((a) => a.id === g.recommendedKeepId)
                    ? g.recommendedKeepId
                    : remaining.reduce(
                        (best, cur) => (cur.fileSize > best.fileSize ? cur : best),
                        remaining[0]
                      ).id;
                  return { ...g, assets: remaining, recommendedKeepId: recommended };
                })
                .filter((g): g is DuplicateGroup => g !== null);
              const survivingGroupIds = new Set(nextGroups.map((g) => g.id));
              const nextOverrides: Record<string, string> = {};
              for (const [gid, aid] of Object.entries(keepOverrides)) {
                if (survivingGroupIds.has(gid) && !idSet.has(aid)) nextOverrides[gid] = aid;
              }

              setGroups(nextGroups);
              setKeepOverrides(nextOverrides);
              setSelectedToDelete(new Set());
              if (Platform.OS !== "web") {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }
              showRecentlyDeletedNotice(ids.length);
            } else {
              trackEvent("duplicate_delete_completed", {
                mode: "selected",
                item_count: ids.length,
                outcome: "failure",
              });
              Alert.alert("Error", "Some items could not be deleted.");
            }
            setDeleting(false);
          },
        },
      ]
    );
  }, [selectedToDelete, selectedSize, groups, keepOverrides, showRecentlyDeletedNotice]);

  if (!permission?.granted) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 20 }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Header onBack={() => router.back()} insetTop={insets.top} />
        <View style={styles.center}>
          <Text style={styles.emptyText}>Photo permission is required to scan for duplicates.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <Header onBack={() => router.back()} insetTop={insets.top} />

      <FlatList
        data={effectiveGroups}
        keyExtractor={(g) => g.id}
        renderItem={({ item }) => (
          <DuplicateGroupCard
            group={item}
            selectedToDelete={selectedToDelete}
            onToggleAsset={handleToggleAsset}
            onSetKeep={handleSetKeep}
            onDeleteOthers={handleDeleteOthersInGroup}
            onDeleteAll={handleDeleteAllInGroup}
            onOpenViewer={handleOpenViewer}
          />
        )}
        ListHeaderComponent={
          <View style={styles.summary}>
            {scanning || !scanned ? (
              <View>
                <View style={styles.scanRow}>
                  <ActivityIndicator color={Colors.primary} />
                  <Text style={styles.summaryText}>
                    {scanPhase === "listing" &&
                      (scanCount > 0
                        ? `Scanning ${scanCount}${scanTotal > 0 ? ` of ${scanTotal}` : ""} photos...`
                        : "Scanning your library...")}
                    {scanPhase === "fingerprinting" &&
                      `Fingerprinting photos... ${hashProgress.processed}/${hashProgress.total}`}
                    {scanPhase === "matching" && "Finding duplicates..."}
                    {scanPhase === "idle" && "Scanning..."}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={cancelling}
                  style={styles.rescanBtn}
                  onPress={() => {
                    if (activeScan.current) {
                      activeScan.current.aborted = true;
                      setCancelling(true);
                    }
                  }}
                  testID="cancel-scan-btn"
                >
                  <Text style={styles.rescanText}>{cancelling ? "Stopping…" : "Stop scan"}</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Text style={styles.summaryTitle}>
                  {effectiveGroups.length === 0
                    ? (scanIssue ? "Scan incomplete" : "No duplicates found")
                    : `${effectiveGroups.length} duplicate group${effectiveGroups.length > 1 ? "s" : ""}`}
                </Text>
                <Text style={styles.summarySubtitle}>
                  {effectiveGroups.length === 0
                    ? (scanIssue ? "No duplicate groups to review from this scan." : "Your photo library looks tidy.")
                    : `${totalDuplicateCount} photos · up to ${formatFileSize(totalPotentialSavings)} can be freed`}
                </Text>
                {scanIssue ? <Text style={styles.scanIssue}>{scanIssue}</Text> : null}
                {effectiveGroups.length > 0 &&
                  <Text style={styles.summarySubtitle}>Review matches before deleting any photos.</Text>}
                <Pressable style={styles.rescanBtn} onPress={scanLibrary} testID="rescan-btn">
                  <Ionicons name="refresh" size={14} color={Colors.primary} />
                  <Text style={styles.rescanText}>Rescan</Text>
                </Pressable>
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          !scanning && scanned && !scanIssue ? (
            <View style={styles.center}>
              <Ionicons name="checkmark-circle" size={56} color={Colors.success} />
              <Text style={styles.emptyTitle}>No matches in checked photos</Text>
              <Text style={styles.emptyText}>
                No obvious duplicates or burst photos were found in this scan.
              </Text>
            </View>
          ) : undefined
        }
        contentContainerStyle={{
          paddingBottom: selectedToDelete.size > 0 ? 120 + insets.bottom : 24 + insets.bottom,
        }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        removeClippedSubviews
      />

      {selectedToDelete.size > 0 && (
        <View
          style={[
            styles.actionBar,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.actionBarTitle}>
              {selectedToDelete.size} selected
            </Text>
            <Text style={styles.actionBarSubtitle}>
              Free up {formatFileSize(selectedSize)}
            </Text>
          </View>
          <Pressable
            style={styles.actionBarBtn}
            onPress={handleDeleteAllSelected}
            testID="delete-all-selected"
          >
            <Ionicons name="trash" size={16} color={Colors.white} />
            <Text style={styles.actionBarBtnText}>Delete</Text>
          </Pressable>
        </View>
      )}

      {deleting && (
        <View style={styles.overlay}>
          <View style={styles.overlayBox}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.overlayText}>Deleting duplicates...</Text>
          </View>
        </View>
      )}

      {viewer && viewerGroup && viewerGroup.assets.length > 0 && (
        <MediaViewer
          key={`${viewerGroup.id}:${viewerGroup.assets.map((asset) => asset.id).join(",")}`}
          assets={viewerGroup.assets}
          initialIndex={Math.min(viewer.index, viewerGroup.assets.length - 1)}
          keepId={viewerGroup.recommendedKeepId}
          onSetKeep={(asset) => handleSetKeep(viewerGroup.id, asset.id)}
          onDelete={handleDeleteFromViewer}
          onClose={() => setViewer(null)}
        />
      )}
    </View>
  );
}

function Header({ onBack, insetTop }: { onBack: () => void; insetTop: number }) {
  return (
    <View style={[styles.header, { paddingTop: insetTop + 8 }]}>
      <Pressable onPress={onBack} style={styles.headerBtn} testID="back-btn">
        <Ionicons name="chevron-back" size={24} color={Colors.text} />
      </Pressable>
      <Text style={styles.headerTitle}>Duplicates</Text>
      <View style={styles.headerBtn} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 12,
  },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: Colors.text,
  },
  summary: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    backgroundColor: Colors.surface,
    borderRadius: 16,
  },
  summaryTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    color: Colors.text,
  },
  summarySubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  scanIssue: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 17,
    color: Colors.danger,
    marginTop: 8,
  },
  summaryText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.textSecondary,
  },
  scanRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rescanBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(0, 201, 167, 0.15)",
  },
  rescanText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.primary,
  },
  center: {
    paddingHorizontal: 32,
    paddingVertical: 48,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: Colors.text,
    marginTop: 8,
  },
  emptyText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
  },
  actionBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 12,
  },
  actionBarTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    color: Colors.text,
  },
  actionBarSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  actionBarBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.danger,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionBarBtnText: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    color: Colors.white,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  overlayBox: {
    backgroundColor: Colors.surface,
    paddingVertical: 24,
    paddingHorizontal: 32,
    borderRadius: 16,
    alignItems: "center",
    gap: 12,
  },
  overlayText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.text,
  },
});
