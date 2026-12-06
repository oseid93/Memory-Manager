import React from "react";
import { View, StyleSheet, Text, Pressable, Platform, Animated, PanResponder, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { MediaFilter, SortOption } from "@/lib/media";
import StorageSummary from "@/components/StorageSummary";
import SortBar from "@/components/SortBar";

interface GalleryControlsDrawerProps {
  expanded: boolean;
  bottomInset: number;
  totalItems: number | null;
  loadedItems: number;
  totalSize: number;
  photoCount: number | null;
  videoCount: number | null;
  activeFilter: MediaFilter;
  activeSort: SortOption;
  onToggle: () => void;
  onOpenFeedback: () => void;
  onFilterChange: (filter: MediaFilter) => void;
  onSortChange: (sort: SortOption) => void;
}

export const COLLAPSED_DRAWER_HEIGHT = 104;
export const EXPANDED_DRAWER_HEIGHT = 250;

export default function GalleryControlsDrawer({
  expanded,
  bottomInset,
  totalItems,
  loadedItems,
  totalSize,
  photoCount,
  videoCount,
  activeFilter,
  activeSort,
  onToggle,
  onOpenFeedback,
  onFilterChange,
  onSortChange,
}: GalleryControlsDrawerProps) {
  const filterLabel = activeFilter === "all" ? "All media" : activeFilter === "photo" ? "Photos" : "Videos";
  const sortLabel = activeSort.charAt(0).toUpperCase() + activeSort.slice(1);
  const [filterSheetVisible, setFilterSheetVisible] = React.useState(false);
  const [drawerHeight, setDrawerHeight] = React.useState(EXPANDED_DRAWER_HEIGHT);
  const filterOptions: { key: MediaFilter; label: string; icon: keyof typeof Ionicons.glyphMap; count: number | null }[] = [
    { key: "all", label: "All media", icon: "grid-outline", count: totalItems },
    { key: "photo", label: "Photos", icon: "image-outline", count: photoCount },
    { key: "video", label: "Videos", icon: "videocam-outline", count: videoCount },
  ];
  const collapsedOffset = Math.max(0, drawerHeight - COLLAPSED_DRAWER_HEIGHT);
  const translateY = React.useRef(new Animated.Value(expanded ? 0 : collapsedOffset)).current;
  const dragStart = React.useRef(expanded ? 0 : collapsedOffset);
  const dragOffset = React.useRef(expanded ? 0 : collapsedOffset);
  const didDrag = React.useRef(false);

  React.useEffect(() => {
    const target = expanded ? 0 : collapsedOffset;
    dragStart.current = target;
    dragOffset.current = target;
    Animated.spring(translateY, {
      toValue: target,
      useNativeDriver: true,
      tension: 70,
      friction: 12,
    }).start();
  }, [collapsedOffset, expanded, translateY]);

  const panResponder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => {
          didDrag.current = false;
          dragStart.current = expanded ? 0 : collapsedOffset;
          translateY.stopAnimation();
        },
        onPanResponderMove: (_, gesture) => {
          if (Math.abs(gesture.dy) > 8) didDrag.current = true;
          const next = Math.max(0, Math.min(collapsedOffset, dragStart.current + gesture.dy));
          dragOffset.current = next;
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const movedEnough = Math.abs(gesture.dy) > 50;
          const shouldExpand = movedEnough ? gesture.dy < 0 : dragOffset.current < collapsedOffset / 2;
          const target = shouldExpand ? 0 : collapsedOffset;
          Animated.spring(translateY, {
            toValue: target,
            useNativeDriver: true,
            tension: 70,
            friction: 12,
          }).start();
          if (shouldExpand !== expanded) onToggle();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: expanded ? 0 : collapsedOffset,
            useNativeDriver: true,
            tension: 70,
            friction: 12,
          }).start();
        },
      }),
    [collapsedOffset, expanded, onToggle, translateY]
  );

  return (
    <Animated.View
      onLayout={({ nativeEvent }) => {
        const nextHeight = Math.ceil(nativeEvent.layout.height);
        setDrawerHeight((current) => current === nextHeight ? current : nextHeight);
      }}
      style={[
        styles.shell,
        { paddingBottom: Math.max(bottomInset, 12), transform: [{ translateY }] },
      ]}
    >
      <View style={styles.quickActions}>
        <Pressable
          style={styles.quickActionButton}
          onPress={onOpenFeedback}
          accessibilityRole="button"
          accessibilityLabel="Send feedback or report an issue"
          hitSlop={6}
          testID="open-feedback"
        >
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.primaryDark} />
        </Pressable>
        <Pressable
          style={[styles.quickActionButton, activeFilter !== "all" && styles.quickActionButtonActive]}
          onPress={() => setFilterSheetVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={`Open media filters. Current filter: ${filterLabel}`}
          hitSlop={6}
          testID="open-filter-sheet"
        >
          <Ionicons name="funnel-outline" size={18} color={Colors.primaryDark} />
        </Pressable>
      </View>
      <Pressable
        onPress={() => {
          if (didDrag.current) {
            didDrag.current = false;
            return;
          }
          if (Platform.OS !== "web") Haptics.selectionAsync();
          onToggle();
        }}
        style={styles.drawerHeader}
        {...panResponder.panHandlers}
        testID="gallery-controls-toggle"
        accessibilityRole="button"
        accessibilityLabel={expanded ? "Collapse gallery controls" : "Expand gallery controls"}
      >
        <View style={styles.handle} />
        <View style={styles.headerRow}>
          <View style={styles.headerIcon}>
            <Ionicons name="options-outline" size={18} color={Colors.primary} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>Viewing {filterLabel}</Text>
            <Text style={styles.headerDetail}>
              Sorted by {sortLabel}
            </Text>
          </View>
          <View style={styles.chevron}>
            <Ionicons name={expanded ? "chevron-down" : "chevron-up"} size={18} color={Colors.primary} />
          </View>
        </View>
      </Pressable>

      <View style={styles.content}>
        <StorageSummary
          loadedItems={loadedItems}
          totalSize={totalSize}
        />
        <SortBar activeSort={activeSort} onSortChange={onSortChange} />
      </View>
      <Modal
        visible={filterSheetVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setFilterSheetVisible(false)}
      >
        <View style={styles.filterOverlay}>
          <Pressable
            style={styles.filterBackdrop}
            onPress={() => setFilterSheetVisible(false)}
            accessibilityLabel="Close media filters"
          />
          <View style={styles.filterSheet} accessibilityViewIsModal>
            <View style={styles.filterSheetHeader}>
              <View>
                <Text style={styles.filterSheetTitle}>Filter media</Text>
                <Text style={styles.filterSheetSubtitle}>Choose what to show in your gallery</Text>
              </View>
              <Pressable
                onPress={() => setFilterSheetVisible(false)}
                style={styles.filterCloseButton}
                accessibilityRole="button"
                accessibilityLabel="Close filters"
                hitSlop={8}
              >
                <Ionicons name="close" size={20} color={Colors.background} />
              </Pressable>
            </View>
            {filterOptions.map((option) => {
              const selected = activeFilter === option.key;
              return (
                <Pressable
                  key={option.key}
                  style={[styles.filterOption, selected && styles.filterOptionSelected]}
                  onPress={() => {
                    if (Platform.OS !== "web") Haptics.selectionAsync();
                    onFilterChange(option.key);
                    setFilterSheetVisible(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  testID={`filter-${option.key}`}
                >
                  <View style={[styles.filterOptionIcon, selected && styles.filterOptionIconSelected]}>
                    <Ionicons
                      name={option.icon}
                      size={18}
                      color={selected ? Colors.white : Colors.primaryDark}
                    />
                  </View>
                  <Text style={[styles.filterOptionLabel, selected && styles.filterOptionLabelSelected]}>
                    {option.label}
                  </Text>
                  <Text style={[styles.filterOptionCount, selected && styles.filterOptionLabelSelected]}>
                    {option.count?.toLocaleString() ?? "—"}
                  </Text>
                  {selected && <Ionicons name="checkmark-circle" size={20} color={Colors.primaryDark} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: Colors.border,
    shadowColor: "#07101F",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 20,
  },
  quickActions: {
    position: "absolute",
    right: 18,
    top: -92,
    gap: 8,
    zIndex: 2,
  },
  quickActionButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: "#DCE4EE",
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 7,
    elevation: 8,
  },
  quickActionButtonActive: {
    backgroundColor: "rgba(0, 201, 167, 0.16)",
    borderColor: Colors.primary,
  },
  drawerHeader: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: Colors.surfaceHighlight,
    alignSelf: "center",
    marginBottom: 9,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 201, 167, 0.12)",
  },
  headerCopy: {
    flex: 1,
    marginLeft: 10,
  },
  headerTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: Colors.background,
  },
  headerDetail: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: "#52637F",
    marginTop: 1,
  },
  chevron: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 12,
    gap: 8,
  },
  filterOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  filterBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(11, 20, 38, 0.56)",
  },
  filterSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 22,
    paddingHorizontal: 18,
    paddingBottom: 28,
  },
  filterSheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  filterSheetTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    color: Colors.background,
  },
  filterSheetSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: "#52637F",
    marginTop: 4,
  },
  filterCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EDF2F7",
  },
  filterOption: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: "#F5F7FA",
    borderWidth: 1,
    borderColor: "#E4EAF1",
  },
  filterOptionSelected: {
    backgroundColor: "rgba(0, 201, 167, 0.1)",
    borderColor: Colors.primary,
  },
  filterOptionIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8EDF3",
  },
  filterOptionIconSelected: {
    backgroundColor: Colors.primaryDark,
  },
  filterOptionLabel: {
    flex: 1,
    marginLeft: 12,
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: Colors.background,
  },
  filterOptionLabelSelected: {
    color: Colors.primaryDark,
  },
  filterOptionCount: {
    marginRight: 10,
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: "#52637F",
  },
});